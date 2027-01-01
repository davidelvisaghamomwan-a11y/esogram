const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

// Exercise the actual screen callback with controlled network responses.
const source = fs.readFileSync('app/(tabs)/home.jsx', 'utf8');
const file = ts.createSourceFile('home.jsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
let callback;
function find(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'loadFirstPage') {
    callback = node.initializer.arguments[0].getText(file);
  }
  ts.forEachChild(node, find);
}
find(file);
assert.ok(callback, 'Home loader must exist');
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function requests() { return { page: deferred(), live: deferred(), ads: deferred(), stories: deferred() }; }
const post = id => ({ id, author: { username: 'author' }, media: [] });
const story = id => ({ id, author: { username: 'author' } });
const tick = () => new Promise(resolve => setImmediate(resolve));
function harness(queue, shared = {}) {
  const state = shared.state ?? {};
  const generation = shared.generation ?? { current: 0 };
  const profile = shared.profile ?? { me: 'alice', users: { alice: { id: 'alice-id' } } };
  const me = profile.me;
  const suggestionOwnerId = profile.users[me]?.id;
  let request;
  const apply = (key, value, initial) => {
    state[key] = typeof value === 'function' ? value(state[key] ?? initial) : value;
  };
  const vars = {
    feedGeneration: generation, useProfileStore: { getState: () => profile }, me, suggestionOwnerId,
    isFeedApiConfigured: false,
    loadHomeFeed: () => { request = queue.shift(); return request.page.promise; },
    loadFollowingFeedPage: () => { request = queue.shift(); return request.page.promise; },
    takeAndroidHomePage: () => undefined,
    readBackgroundContent: async () => null,
    freshSection: () => null,
    cacheMediaSource: (_background, source) => source,
    readCachedHome: async () => null,
    writeCachedHome: () => {},
    fetchPostById: async () => null,
    Platform: { OS: 'ios' },
    PAGE_SIZE: 10, feedView: 'forYou',
    useStoryStore: { getState: () => ({ syncFromServer: () => request.stories.promise }) },
    fetchLiveSessions: () => request.live.promise,
    fetchDeliveredAds: () => request.ads.promise,
    setLiveSessions: value => { apply('live', value); },
    setSponsoredAds: value => { apply('ads', value); },
    setPosts: value => { apply('posts', value, []); },
    setFeedError: value => { apply('error', value); },
    setStories: value => { apply('stories', value, []); },
    setCursor: value => { apply('cursor', value); },
    setLoading: value => { apply('loading', value); },
    setNewHashtagPosts: () => {}, seenHashtagPosts: { current: null },
    setNewHomeCount: () => {}, queuedHome: { current: null },
    postsOnScreen: { current: [] }, currentViewportPost: { current: null }, focusTargetRef: { current: null },
    scrollHomeToTop: () => {},
    pendingDeleteIds: [], hiddenPostIds: ['hidden'], showNote: value => { state.note = value; },
  };
  const loader = new Function(...Object.keys(vars), `return (${callback});`)(...Object.values(vars));
  return { loader, state, generation, profile };
}
(async () => {
  const slow = requests();
  const first = harness([slow]);
  const loading = first.loader();
  slow.page.resolve({ posts: [post('shown'), post('hidden')], stories: [story('story')], cursor: 'next' });
  await loading;
  assert.deepEqual(first.state.posts.map(row => row.id), ['shown'], 'show available, non-hidden posts before optional responses');
  assert.equal(first.state.loading, false, 'finish loading without waiting for extras');
  assert.equal(first.state.cursor, 'next');
  assert.equal(first.state.stories, undefined, 'feed stories wait for story sync');
  slow.live.resolve(['live']); slow.ads.resolve({ ads: ['ad'] }); slow.stories.resolve();
  await tick();
  assert.deepEqual(first.state.live, ['live']);
  assert.deepEqual(first.state.ads, ['ad']);
  assert.equal(first.state.stories[0].id, 'story');

  const failed = requests();
  const errors = harness([failed]);
  const failedLoad = errors.loader();
  failed.live.reject(Error('offline')); failed.ads.reject(Error('offline')); failed.stories.reject(Error('offline'));
  failed.page.resolve({ posts: [], stories: [story('still-shown')], cursor: null, error: 'offline' });
  await failedLoad; await tick();
  assert.equal(errors.state.error, 'offline', 'feed failures remain visible');
  assert.deepEqual(errors.state.live, []);
  assert.deepEqual(errors.state.ads, []);
  assert.equal(errors.state.stories[0].id, 'still-shown', 'story sync failure retains the existing fallback');

  const old = requests(), fresh = requests();
  const racing = harness([old, fresh]);
  const oldLoad = racing.loader(), freshLoad = racing.loader();
  fresh.page.resolve({ posts: [post('new')], stories: [story('new-story')], cursor: null });
  fresh.live.resolve(['new-live']); fresh.ads.resolve({ ads: ['new-ad'] }); fresh.stories.resolve();
  await freshLoad; await tick();
  old.page.resolve({ posts: [post('old')], stories: [story('old-story')], cursor: 'old' });
  old.live.resolve(['old-live']); old.ads.resolve({ ads: ['old-ad'] }); old.stories.resolve();
  await oldLoad; await tick();
  assert.equal(racing.state.posts[0].id, 'new', 'old feed results cannot replace a newer load');
  assert.deepEqual(racing.state.live, ['new-live']);
  assert.deepEqual(racing.state.ads, ['new-ad']);
  assert.equal(racing.state.stories[0].id, 'new-story');

  for (const change of ['account', 'focus']) {
    const pending = requests();
    const isolated = harness([pending]);
    const result = isolated.loader();
    if (change === 'account') isolated.profile.me = 'bob';
    else isolated.generation.current += 1;
    pending.page.resolve({ posts: [post('private')], stories: [story('private-story')], cursor: null });
    pending.live.resolve(['private-live']); pending.ads.resolve({ ads: ['private-ad'] }); pending.stories.resolve();
    await result; await tick();
    assert.deepEqual(isolated.state, {}, `${change} change must discard stale results`);
  }
  console.log('Home loading: fast feed, optional failures, and stale request isolation passed');
})().catch(error => { console.error(error); process.exitCode = 1; });
