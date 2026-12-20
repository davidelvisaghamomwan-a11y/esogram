/**
 * Fast profile loading checks + timings.
 *
 * Loads the real TypeScript helpers (lib/profileFast.ts, lib/profileCache.ts,
 * lib/profilePrefetch.ts) with a mock AsyncStorage, a mock expo-image and a
 * mock network with a 150 ms delay. It measures cache-first profile opens on
 * Node only; it does not measure a device or the real Worker.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { performance } = require('node:perf_hooks');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadTs(file, mocks, cache) {
  const resolved = path.resolve(file);
  if (cache.has(resolved)) return cache.get(resolved).exports;
  const source = fs.readFileSync(resolved, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  cache.set(resolved, mod);
  const localRequire = (spec) => {
    if (Object.prototype.hasOwnProperty.call(mocks, spec)) return mocks[spec];
    if (spec.startsWith('@/')) {
      const base = path.resolve(spec.slice(2));
      for (const candidate of [`${base}.ts`, `${base}.tsx`, base, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return loadTs(candidate, mocks, cache);
      }
    }
    if (spec.startsWith('.')) {
      const base = path.resolve(path.dirname(resolved), spec);
      for (const candidate of [`${base}.ts`, base, path.join(base, 'index.ts')]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return loadTs(candidate, mocks, cache);
      }
    }
    return require(spec);
  };
  new Function('require', 'module', 'exports', js)(localRequire, mod, mod.exports);
  return mod.exports;
}

const STORAGE_LATENCY_MS = 2;
const NETWORK_LATENCY_MS = 150;
const storageMap = new Map();
const storage = {
  async getItem(key) {
    await sleep(STORAGE_LATENCY_MS);
    return storageMap.has(key) ? storageMap.get(key) : null;
  },
  async setItem(key, value) {
    await sleep(STORAGE_LATENCY_MS);
    storageMap.set(key, String(value));
  },
  async removeItem(key) {
    await sleep(STORAGE_LATENCY_MS);
    storageMap.delete(key);
  },
};

const tile = (page, index) => ({ id: `p${page}-${index}`, image: `https://cdn.example.test/media/post/thumb-${page}-${index}.jpg` });
const tiles = (page, count = 12) => Array.from({ length: count }, (_, index) => tile(page, index + 1));
const feedPosts = (page, count = 12) => tiles(page, count).map((item, index) => ({
  id: item.id,
  author: { id: 'u1', username: 'nova', avatar: '' },
  media: [{ id: `${item.id}-media-0`, type: 'image', url: `https://cdn.example.test/media/post/full-${page}-${index + 1}.jpg`, thumbnail: item.image }],
  image: item.image,
  caption: `post ${page}-${index + 1}`,
  tags: [],
  createdAt: '2026-12-20T00:00:00.000Z',
  likes: 0,
  likedByMe: false,
  savedByMe: false,
  comments: [],
}));
const makePage = (cursor) => {
  const pageNumber = cursor === null ? 1 : cursor === 'c2' ? 2 : 3;
  const next = pageNumber === 1 ? 'c2' : pageNumber === 2 ? 'c3' : null;
  return { tiles: tiles(pageNumber), posts: feedPosts(pageNumber), cursor: next, total: 36 };
};

const fetchCalls = [];
const apiMock = {
  async fetchProfilePostsPage(username, cursor, limit) {
    fetchCalls.push({ username, cursor, limit });
    await sleep(NETWORK_LATENCY_MS);
    return makePage(cursor);
  },
};
const prefetchedImages = [];
const imageMock = {
  Image: {
    async prefetch(urls) {
      prefetchedImages.push(Array.isArray(urls) ? urls : [urls]);
    },
  },
};

const cache = new Map();
const mocks = {
  '@react-native-async-storage/async-storage': storage,
  'expo-image': imageMock,
  '@/lib/api': apiMock,
};
const fast = loadTs('lib/profileFast.ts', mocks, cache);
const profileCache = loadTs('lib/profileCache.ts', mocks, cache);
const profilePrefetch = loadTs('lib/profilePrefetch.ts', mocks, cache);

(async () => {
  // 1. Pure page helpers.
  assert.equal(fast.PROFILE_PAGE_SIZE, 12);
  assert.equal(fast.PROFILE_MAX_CACHED_TILES, 48);
  assert.ok(fast.PROFILE_PREFETCH_THRESHOLD_PX >= 500);
  assert.equal(fast.sameProfileHandle('@Nova_AI', 'nova_ai'), true);
  assert.equal(fast.profileHandleKey(' @Nova '), 'nova');
  const page1 = makePage(null);
  const page12 = { ...page1, tiles: page1.tiles.slice(0, 12), posts: page1.posts.slice(0, 12) };
  const page2 = makePage('c2');
  const appended = fast.appendProfilePage(page12, page2);
  assert.equal(appended.tiles.length, 24);
  assert.equal(appended.cursor, 'c3');
  const withDuplicate = fast.appendProfilePage(
    { tiles: [page12.tiles[0]], posts: [], cursor: null, total: null },
    { tiles: [page12.tiles[0], page2.tiles[0]], posts: [], cursor: 'c3', total: null }
  );
  assert.equal(withDuplicate.tiles.length, 2, 'duplicate tiles are dropped');
  let capped = { tiles: [], posts: [], cursor: null, total: null };
  for (let index = 1; index <= 6; index += 1) capped = fast.appendProfilePage(capped, makePage(index === 1 ? null : index === 2 ? 'c2' : 'c3'));
  assert.ok(capped.tiles.length <= 48, 'cache tiles are capped');
  const refreshed = fast.refreshFirstProfilePage({ tiles: page12.tiles, posts: page12.posts, cursor: 'c2', total: 36 }, {
    tiles: [tile(9, 1), tile(9, 2)], posts: feedPosts(9, 2), cursor: 'c9', total: 37,
  });
  assert.deepEqual(refreshed.tiles.slice(0, 2).map((item) => item.id), ['p9-1', 'p9-2'], 'fresh tiles replace the top');
  assert.equal(refreshed.tiles.length, 14, 'cached older tiles stay during background refresh');
  assert.equal(refreshed.cursor, 'c9');
  assert.equal(fast.shouldPrefetchNextProfilePage('c2', false, false), true);
  assert.equal(fast.shouldPrefetchNextProfilePage(null, false, false), false);
  assert.equal(fast.shouldPrefetchNextProfilePage('c2', true, false), false);
  assert.equal(fast.shouldPrefetchNextProfilePage('c2', false, true), false);
  assert.equal(fast.isNearProfileGridEnd(1000, 500, 2400), true, 'prefetch starts 900 px before the bottom');
  assert.equal(fast.isNearProfileGridEnd(0, 500, 2400), false);
  assert.equal(fast.isNearProfileGridEnd(0, 500, 5000), false);
  const mappedApi = fast.profileUserFromApi({
    id: 'c1', username: 'nova_ai', displayName: 'Nova', avatar: 'https://cdn.example.test/a.webp', bio: 'AI star',
    website: null, pronouns: null, gender: null, posts: 1, followers: 2, following: 3, isFollowing: false, isMe: false, isVerified: true,
  });
  assert.equal(mappedApi.username, 'nova_ai');
  assert.equal(mappedApi.displayName, 'Nova');
  assert.equal(mappedApi.avatar, 'https://cdn.example.test/a.webp');
  assert.equal(mappedApi.bio, 'AI star');
  assert.equal(mappedApi.isVerified, true);
  const mappedAi = fast.profileUserFromCharacter({ id: 'c2', handle: 'orion', name: 'Orion', bio: 'Space', avatar_url: 'https://cdn.example.test/o.webp' });
  assert.equal(mappedAi.username, 'orion');
  assert.equal(mappedAi.displayName, 'Orion');
  assert.equal(mappedAi.avatar, 'https://cdn.example.test/o.webp');
  console.log('Profile helpers: 12 per page, dedupe/cap merges, refresh keeps cached rows, prefetch thresholds');

  // 2. Cold open vs warm open (simulated 150 ms network).
  profileCache.clearProfileMemoryCache();
  storageMap.clear();
  fetchCalls.length = 0;
  const viewer = 'me';
  const coldStart = performance.now();
  const coldPage = await apiMock.fetchProfilePostsPage('nova_ai', null, fast.PROFILE_PAGE_SIZE);
  const coldMs = performance.now() - coldStart;
  await profileCache.writeCachedProfile(viewer, 'nova_ai', {
    tiles: coldPage.tiles, posts: coldPage.posts, cursor: coldPage.cursor, total: coldPage.total, profile: mappedAi,
  });
  await profileCache.writeCachedSummary(viewer, 'nova_ai', mappedAi);
  assert.equal(coldPage.tiles.length, 12);
  assert.equal(fetchCalls[0].limit, 12);
  const instantStart = performance.now();
  const cachedNow = profileCache.peekCachedProfile(viewer, 'NOVA_AI');
  const warmTiles = cachedNow.tiles;
  const warmMs = performance.now() - instantStart;
  assert.ok(cachedNow && warmTiles.length === 12, 'memory cache returns the grid at once');
  assert.equal(cachedNow.profile.displayName, 'Orion');
  assert.ok(warmMs < 5, `warm profile cache read must be instant (took ${warmMs.toFixed(3)} ms)`);
  const noNetworkCalls = fetchCalls.length;
  const warmRead = await profileCache.readCachedProfile(viewer, 'nova_ai');
  assert.equal(warmRead.tiles.length, 12);
  assert.equal(fetchCalls.length, noNetworkCalls, 'warm read never touches the network');

  // 3. Cold app start: memory cleared, disk cache still answers without the network.
  profileCache.clearProfileMemoryCache();
  const diskStart = performance.now();
  const diskPage = await profileCache.readCachedProfile(viewer, 'nova_ai');
  const diskMs = performance.now() - diskStart;
  assert.equal(diskPage.tiles.length, 12);
  assert.equal(fetchCalls.length, noNetworkCalls, 'disk cache read does not wait for the network');
  assert.ok(diskMs < NETWORK_LATENCY_MS, `disk cache read (${diskMs.toFixed(1)} ms) is faster than the simulated network`);

  // 4. Stale disk entries older than three days are dropped.
  profileCache.clearProfileMemoryCache();
  const staleKey = Object.keys(Object.fromEntries(storageMap)).find((key) => key.includes('nova_ai') && key.includes('me'));
  assert.ok(staleKey, 'profile page cache key exists on disk');
  const staleValue = JSON.parse(storageMap.get(staleKey));
  staleValue.savedAt = Date.now() - 4 * 24 * 60 * 60 * 1000;
  storageMap.set(staleKey, JSON.stringify(staleValue));
  const staleRead = await profileCache.readCachedProfile(viewer, 'nova_ai');
  assert.equal(staleRead, null);
  await sleep(STORAGE_LATENCY_MS + 4);
  assert.equal(storageMap.has(staleKey), false, 'stale cache entry removed');
  assert.equal((await profileCache.readCachedSummary(viewer, 'nova_ai')).displayName, 'Orion', 'summary cache still opens the header');

  // 5. Summary cache (avatar/name/bio shown before the grid).
  const summaryBefore = profileCache.peekCachedSummary(viewer, 'nova_ai');
  assert.equal(summaryBefore.bio, 'Space');
  profileCache.clearProfileMemoryCache();
  const summaryDisk = await profileCache.readCachedSummary(viewer, 'nova_ai');
  assert.equal(summaryDisk.avatar, 'https://cdn.example.test/o.webp');
  await profileCache.writeCachedSummary('other-viewer', 'nova_ai', { ...mappedAi, displayName: 'Other viewer copy' });
  assert.equal(profileCache.peekCachedSummary('me', 'nova_ai').displayName, 'Orion', 'viewer caches stay apart');

  // 6. AI character directory: instant header after Home loaded the characters.
  profileCache.clearProfileMemoryCache();
  storageMap.clear();
  profileCache.rememberCharacterDirectory([
    { id: 'c2', handle: 'orion', name: 'Orion', bio: 'Space', avatar_url: 'https://cdn.example.test/o.webp' },
    { id: 'c3', handle: 'lyra', name: 'Lyra', bio: 'Music', avatar_url: 'https://cdn.example.test/l.webp' },
  ]);
  const dirStart = performance.now();
  const directoryHit = profileCache.peekCachedCharacterProfile('@ORION');
  const dirMs = performance.now() - dirStart;
  assert.equal(directoryHit.displayName, 'Orion');
  assert.equal(directoryHit.bio, 'Space');
  assert.equal(directoryHit.avatar, 'https://cdn.example.test/o.webp');
  assert.ok(dirMs < 1, `AI directory header lookup is instant (took ${dirMs.toFixed(4)} ms)`);
  await sleep(10); // let the debounced directory save finish
  profileCache.clearProfileMemoryCache();
  const directoryDisk = await profileCache.readCachedCharacterProfile('orion');
  assert.equal(directoryDisk.displayName, 'Orion', 'directory survives a restart');
  assert.equal(fetchCalls.length, noNetworkCalls, 'directory read never touches the network');

  // 7. Prefetch next page: one request, thumbnails preloaded, next open instant.
  profileCache.clearProfileMemoryCache();
  fetchCalls.length = 0;
  prefetchedImages.length = 0;
  const prefetchStart = performance.now();
  const [first, second] = await Promise.all([
    profilePrefetch.prefetchNextProfilePage('nova_ai', 'c2'),
    profilePrefetch.prefetchNextProfilePage('nova_ai', 'c2'),
  ]);
  const prefetchMs = performance.now() - prefetchStart;
  assert.equal(first.tiles.length, 12);
  assert.equal(second.tiles.length, 12);
  assert.equal(fetchCalls.length, 1, 'concurrent prefetch calls share one request');
  assert.equal(fetchCalls[0].limit, 12);
  assert.equal(fetchCalls[0].cursor, 'c2');
  assert.equal(prefetchedImages.length, 1);
  assert.equal(prefetchedImages[0].length, 12, 'thumbnails of the next page are prefetched');
  assert.ok(prefetchedImages[0].every((url) => url.includes('thumb-2-')), 'only thumbnails, not full media');
  assert.equal(prefetchedImages[0].some((url) => url.includes('full-')), false);
  const consumeStart = performance.now();
  const consumed = await profilePrefetch.takeOrPrefetchProfilePage('nova_ai', 'c2');
  const consumeMs = performance.now() - consumeStart;
  assert.equal(consumed.tiles.length, 12);
  assert.equal(fetchCalls.length, 1, 'consuming a prefetched page makes no network request');
  assert.ok(consumeMs < 5, `prefetched page open is instant (took ${consumeMs.toFixed(3)} ms)`);
  const nextStart = performance.now();
  const consumedAgain = await profilePrefetch.takeOrPrefetchProfilePage('nova_ai', 'c2');
  const nextMs = performance.now() - nextStart;
  assert.equal(consumedAgain.tiles.length, 12);
  assert.equal(fetchCalls.length, 2, 'a consumed page is fetched again when needed');
  assert.ok(nextMs >= NETWORK_LATENCY_MS - 5, 'non-prefetched page waits for the network');
  const noCursor = await profilePrefetch.prefetchNextProfilePage('nova_ai', null);
  assert.equal(noCursor, null);
  assert.equal(fetchCalls.length, 2);
  assert.deepEqual(profilePrefetch.profileThumbnailUrls([{ id: 'x', image: 'https://cdn.example.test/t.jpg' }, { id: 'y', image: { uri: 'https://cdn.example.test/u.jpg' } }, { id: 'z', image: 'local-key' }]), [
    'https://cdn.example.test/t.jpg', 'https://cdn.example.test/u.jpg',
  ]);
  console.log(`Timing: cold profile open ${coldMs.toFixed(1)} ms (simulated ${NETWORK_LATENCY_MS} ms network); warm memory open ${warmMs.toFixed(3)} ms; disk cache open ${diskMs.toFixed(1)} ms (vs ${NETWORK_LATENCY_MS} ms network); AI directory header ${dirMs.toFixed(4)} ms; prefetched page open ${consumeMs.toFixed(3)} ms (prefetch ${prefetchMs.toFixed(1)} ms, next fetch ${nextMs.toFixed(1)} ms)`);

  // 8. Source wiring checks.
  const screen = fs.readFileSync('components/profile/ProfileScreen.tsx', 'utf8');
  for (const needle of [
    'const GRID_PAGE_SIZE = PROFILE_GRID_LIMIT;',
    'useQuery({',
    "queryKey: ['profile', profileKey]",
    'placeholderData: profilePlaceholder(profileSeedPartial)',
    'staleTime: PROFILE_STALE_MS',
    'useInfiniteQuery({',
    "queryKey: ['profile-posts', profileKey]",
    'fetchProfileGridPageFor(profileSeedPartial, pageParam)',
    'flattenProfileGridPages(gridQuery.data?.pages)',
    'PROFILE_PREFETCH_THRESHOLD_PX',
    'privateLocked',
  ]) assert.ok(screen.includes(needle), `ProfileScreen contains ${needle}`);
  assert.ok(!screen.includes('ActivityIndicator color={theme.textMuted} />\n      </View>'), 'no full-screen spinner while loading');
  const grid = fs.readFileSync('components/ProfileGrid.tsx', 'utf8');
  assert.ok(grid.includes("from 'expo-image'"));
  assert.ok(grid.includes('cachePolicy="memory-disk"'));
  assert.ok(grid.includes('recyclingKey={item.id}'));
  assert.ok(grid.includes('numColumns={3}'));
  assert.ok(grid.includes('placeholder={GRID_PLACEHOLDER}'));
  assert.ok(!grid.includes('StoryThumbnail'), 'grid uses cached thumbnails everywhere');
  const route = fs.readFileSync('app/profile/[username]/index.tsx', 'utf8');
  for (const needle of ['peekCachedCharacterProfile', 'readCachedCharacterProfile', 'peekCachedSummary', 'readCachedSummary', 'readCachedProfile', 'partialProfileFromParams', 'ProfileScreen']) {
    assert.ok(route.includes(needle), `profile route contains ${needle}`);
  }
  assert.ok(!route.includes('ActivityIndicator'), 'profile route never shows a full-screen spinner');
  const queries = fs.readFileSync('lib/profileQueries.ts', 'utf8');
  for (const needle of ['usePrefetchProfile', 'prefetchQuery', 'prefetchInfiniteQuery', 'optimisticallyUpdateFollow', 'optimisticallyUpdateBlock', 'optimisticallyUpdateProfileEdit', 'PROFILE_GRID_LIMIT = 12', 'PROFILE_STALE_MS = 60_000']) {
    assert.ok(queries.includes(needle), `profileQueries contains ${needle}`);
  }
  const postHeader = fs.readFileSync('components/posts/PostHeader.tsx', 'utf8');
  assert.ok(postHeader.includes('onPressIn={() => prefetchProfile(authorProfile)}'), 'feed author starts prefetch on press-in');
  const commentRow = fs.readFileSync('components/comments/CommentRow.tsx', 'utf8');
  assert.ok(commentRow.includes('onPressIn={() => prefetchProfile(commentAuthor)}'), 'comment author starts prefetch on press-in');
  const searchRows = fs.readFileSync('components/discover/SearchRows.tsx', 'utf8');
  assert.ok(searchRows.includes('prefetchProfile(personProfile)'), 'search rows start prefetch on press-in');
  const config = fs.readFileSync('lib/config.ts', 'utf8');
  assert.ok(config.includes('EXPO_PUBLIC_MEDIA_CDN_URL'));
  assert.ok(config.includes('MEDIA_CDN_URL'));
  const api = fs.readFileSync('lib/api.ts', 'utf8');
  assert.ok(api.includes('MEDIA_CDN_URL || API_BASE'));
  assert.ok(api.includes('low_key: input.lowKey'));
  const feed = fs.readFileSync('lib/feed.ts', 'utf8');
  assert.ok(feed.includes('MEDIA_CDN_URL || API_BASE'));
  assert.ok(feed.includes('lowUrl: row.low_url'));
  console.log('Source wiring: cached profile header/grid, 12-tile pages, prefetch, expo-image cachePolicy, CDN media URL');

  console.log('Profile fast load checks passed');
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
