const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');

function loadTs(file, mocks = {}) {
  const source = fs.readFileSync(file, 'utf8');
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id in mocks) return mocks[id];
    throw new Error(`Unexpected import ${id} from ${file}`);
  }, mod, mod.exports);
  return mod.exports;
}

// ---------------------------------------------------------------------------
// Tray filtering and ordering (follow A/B/C, view A)
// ---------------------------------------------------------------------------
const { isStoryLive, orderStoryTray } = loadTs('lib/storyNavigation.ts');
const now = Date.parse('2026-12-12T12:00:00Z');
const entry = (username, id, hoursAgo, extra = {}) => ({
  id,
  author: { username },
  createdAt: new Date(now - hoursAgo * 3600000).toISOString(),
  expiresAt: new Date(now - hoursAgo * 3600000 + 86400000).toISOString(),
  seen: false,
  isMine: username === 'me',
  audience: 'everyone',
  ...extra,
});
const names = (items) => items.map((item) => item.author.username);
const ids = (items) => items.map((item) => item.id);
const options = {
  me: 'me',
  following: ['A', 'B', 'C', 'E', 'M'],
  muted: ['M'],
  now,
  seenOrder: {},
};

const initial = [
  entry('me', 'my-story', 0.5),
  entry('D', 'unfollowed-story', 0.1),
  entry('E', 'expired-story', 25),
  entry('E', 'expired-story-late-expiry', 25, { expiresAt: new Date(now + 3600000).toISOString() }),
  entry('A', 'a-story', 1),
  entry('B', 'b-story', 2),
  entry('C', 'c-story', 3),
  entry('M', 'muted-story', 0.2),
];
const beforeView = orderStoryTray(initial, options);
assert.deepEqual(names(beforeView), ['me', 'C', 'B', 'A', 'M'], 'unseen rings go oldest story first');
assert.equal(ids(beforeView).includes('unfollowed-story'), false, 'unfollowed accounts never enter the tray');
assert.equal(ids(beforeView).includes('expired-story'), false, 'expired 24h stories are removed');
assert.equal(ids(beforeView).includes('expired-story-late-expiry'), false, 'a late remote expiry cannot keep a 24h story in the tray');
assert.equal(beforeView.at(-1).author.username, 'M', 'muted accounts always sit at the very end');
assert.equal(isStoryLive(initial[2], now), false, 'a story exactly 24h old or older is expired');

// View A: A's ring turns seen and moves behind unseen B and C.
const aFinishedAt = now - 1000;
const afterViewA = initial.map((story) =>
  story.author.username === 'A' ? { ...story, seen: true } : story
);
const viewedA = orderStoryTray(afterViewA, {
  ...options,
  seenOrder: { ...options.seenOrder, A: aFinishedAt },
});
assert.deepEqual(names(viewedA), ['me', 'C', 'B', 'A', 'M']);
assert.equal(viewedA.find((story) => story.author.username === 'A').seen, true);

// Finishing B later moves B to the seen group; seen rings go oldest story first.
const afterViewB = afterViewA.map((story) =>
  story.author.username === 'B' ? { ...story, seen: true } : story
);
const viewedB = orderStoryTray(afterViewB, {
  ...options,
  seenOrder: { A: aFinishedAt, B: now },
});
assert.deepEqual(names(viewedB), ['me', 'C', 'B', 'A', 'M'], 'unseen C first, then seen B (older) before A');

// Reopening uses the saved seen flags: seen rings stay behind unseen rings.
const reopened = orderStoryTray(afterViewB, {
  ...options,
  seenOrder: { A: aFinishedAt, B: now },
});
assert.deepEqual(ids(reopened), ids(viewedB));

// A posts a new story later: it is unseen but newest, so older unseen C plays first.
const laterNow = now + 3600000;
const afterNewStory = afterViewB.map((story) =>
  story.author.username === 'A'
    ? {
        ...story,
        id: 'a-new-story',
        createdAt: new Date(laterNow - 1000).toISOString(),
        expiresAt: new Date(laterNow - 1000 + 86400000).toISOString(),
        seen: false,
      }
    : story
);
const reposted = orderStoryTray(afterNewStory, {
  ...options,
  now: laterNow,
  seenOrder: { A: aFinishedAt, B: now },
});
assert.deepEqual(names(reposted), ['me', 'C', 'A', 'B', 'M'], 'unseen oldest first, then seen oldest first');
assert.equal(reposted[2].id, 'a-new-story');
assert.equal(reposted[2].seen, false, 'a new story gets the gradient ring again');

// ---------------------------------------------------------------------------
// Story store: seen and finish order persist across a simulated app reopen
// ---------------------------------------------------------------------------
let storedRaw = null;
const remoteSeen = [];
const storyStoreMocks = {
  '@/lib/firebase': { auth: null },
  '@/lib/launchCleanup': { ensureLaunchCleanup: async () => {} },
  '@/lib/backgroundContentCache': { readBackgroundContent: async () => null, freshSection: () => undefined },
  '@react-native-async-storage/async-storage': {
    __esModule: true,
    default: {
      getItem: async () => storedRaw,
      setItem: async (_key, value) => { storedRaw = value; },
    },
  },
  zustand: { create: (init) => createStore(init) },
  '@/lib/storyData': { DEFAULT_STORY_SETTINGS: { saveToArchive: true }, seedStories: () => ({}), findStoryIn: () => null },
  '@/lib/storyTheme': { STORY_DURATION: { photo: 5000, videoFallback: 15000, boomerang: 3000 } },
  '@/lib/storyDuration': {
    STORY_PHOTO_MS: 15000,
    STORY_PHOTO_DB_MUSIC_MS: 30000,
    STORY_VIDEO_MAX_MS: 60000,
    resolveStoryDurationMs: (item) => {
      if (item?.kind === 'boomerang') return 3000;
      if (item?.kind === 'video') {
        const ms = Number(item.actualDurationMs ?? item.durationMs);
        return Number.isFinite(ms) && ms >= 1000 ? Math.min(60000, ms) : 60000;
      }
      if (item?.kind === 'photo' && item.music?.fromDatabase === true) return 30000;
      return 15000;
    },
  },
  '@/lib/storyNavigation': { liveStories: (items) => items },
  '@/lib/config': { isApiConfigured: false },
  '@/lib/media/mixVideoAudio': { mixVideoAudio: async () => ({ uri: 'file:///mixed.mp4' }) },
  '@/lib/uploads': { uploadStoryMedia: async () => ({ key: 'story/key' }) },
  '@/store/profileStore': { useProfileStore: { getState: () => ({ me: 'me' }) } },
  '@/store/settingsStore': { useSettingsStore: { getState: () => ({ closeFriends: [] }) } },
  '@/utils/cloudflareApi': { getUploadUrl: async () => null, uploadToSignedUrl: async () => false },
  '@/lib/storyApi': {
    markStorySeen: async (id) => { remoteSeen.push(id); return true; },
    answerQuestion: async () => {}, answerQuiz: async () => {}, createStory: async () => ({ id: 'remote' }),
    deleteStoryRemote: async () => true, fetchStoryFeed: async () => [], likeStoryRemote: async () => true,
    isStoryPrivacyEnforced: async () => true, isStoryPositionSupported: async () => true,
    replyToStory: async () => true, slideEmoji: async () => {}, votePoll: async () => {},
  },
};
const { useStoryStore } = loadTs('store/storyStore.ts', storyStoreMocks);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const storyRow = (username, id, remoteId) => ({
  id, remoteId, username, kind: 'photo', image: 'https://example.test/story.jpg',
  createdAt: new Date().toISOString(), audience: 'everyone', stickers: [], likes: 0, replies: 0, viewers: [],
});

(async () => {
  const store = useStoryStore;
  store.setState({
    stories: {
      A: [storyRow('A', 'a-one', 'remote-a-one'), storyRow('A', 'a-two', 'remote-a-two')],
      B: [storyRow('B', 'b-one', 'remote-b-one')],
      C: [storyRow('C', 'c-one', 'remote-c-one')],
    },
    seen: {},
    seenOrder: {},
    status: 'ready',
  });

  store.getState().markSeen('a-one');
  await flush();
  assert.equal(JSON.parse(storedRaw).seen['a-one'], true, 'markSeen saves the seen story');
  assert.equal(JSON.parse(storedRaw).seenOrder.A, undefined, 'A stays unseen while another A story is unwatched');

  store.getState().markSeen('a-two');
  await flush();
  const savedAfterA = JSON.parse(storedRaw);
  assert.equal(savedAfterA.seen['a-two'], true);
  assert.ok(savedAfterA.seenOrder.A > 0, 'finishing all of A stores the finish time');
  assert.ok(remoteSeen.includes('remote-a-one') && remoteSeen.includes('remote-a-two'));

  // A new A story arrives, then the viewer finishes A: all A stories are seen
  // and the ring moves to the back again.
  store.getState().receiveStory(storyRow('A', 'a-three', 'remote-a-three'));
  await flush();
  store.getState().markOwnerSeen('A');
  await flush();
  const savedAfterFinish = JSON.parse(storedRaw);
  assert.equal(savedAfterFinish.seen['a-three'], true, 'markOwnerSeen marks every live story from that account');
  assert.ok(remoteSeen.includes('remote-a-three'));
  assert.ok(savedAfterFinish.seenOrder.A >= savedAfterA.seenOrder.A);

  // Simulate an app restart: hydrate reads seen flags and finish order back.
  store.setState({ status: 'idle', seen: {}, seenOrder: {}, stories: {} });
  await store.getState().hydrate();
  const reopenedStore = store.getState();
  assert.equal(reopenedStore.seen['a-one'], true, 'seen survives an app reopen');
  assert.equal(reopenedStore.seen['a-two'], true, 'seen survives an app reopen');
  assert.equal(reopenedStore.seen['a-three'], true, 'seen survives an app reopen');
  assert.equal(reopenedStore.seenOrder.A, savedAfterFinish.seenOrder.A, 'finish order survives an app reopen');
  assert.deepEqual(Object.keys(reopenedStore.stories).sort(), ['A', 'B', 'C']);

  console.log('Story tray order checks passed: followed only, unseen first (oldest first), seen after unseen (oldest first), muted at end, expiry removed, seen order saved.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
