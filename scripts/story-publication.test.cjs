const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { createStore } = require('zustand/vanilla');
let storageFails = false;
let lastStored;
const storage = { getItem: async () => null, setItem: async (_key, value) => { if (storageFails) throw Error('storage full'); lastStored = JSON.parse(value); } };
let privacy = true;
let positionSupported = true;
let uploadFails = false;
let created = { id: 'server-story' };
let deleteSucceeds = false;
let deleteResponse;
let feedRows = null;
let failStoryMix = false;
const storyMixCalls = [];
const uploads = [];
const calls = [];
const mockApi = {
  isStoryPrivacyEnforced: async () => privacy,
  isStoryPositionSupported: async () => positionSupported,
  createStory: async (body) => { calls.push(['create', body]); return created; },
  deleteStoryRemote: async (id) => { calls.push(['delete', id]); return deleteResponse ?? deleteSucceeds; },
  markStorySeen: async (id) => { calls.push(['seen', id]); return true; },
  likeStoryRemote: async (id, liked) => { calls.push(['like', id, liked]); return true; },
  votePoll: async () => {}, answerQuiz: async () => {}, answerQuestion: async () => {}, slideEmoji: async () => {},
  fetchStoryFeed: async () => feedRows, replyToStory: async () => true,
};
const mocks = {
  '@/lib/firebase': { auth: null },
  '@/lib/launchCleanup': { ensureLaunchCleanup: async () => {} },
  '@/lib/backgroundContentCache': { readBackgroundContent: async () => null, freshSection: () => undefined },
  '@react-native-async-storage/async-storage': { __esModule: true, default: storage },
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
  '@/lib/config': { isApiConfigured: true },
  '@/lib/media/mixVideoAudio': { mixVideoAudio: async (uri, trackId, options) => { storyMixCalls.push({ uri, trackId, options }); if (failStoryMix) throw new Error('story audio mix failed'); return { uri: 'file:///mixed-story.mp4', durationMs: options.videoDurationMs }; } },
  '@/lib/uploads': { uploadStoryMedia: async (media) => { uploads.push(media); if (uploadFails) throw Error('offline'); return { key: 'story/owner/media', mocked: false }; } },
  '@/store/profileStore': { useProfileStore: { getState: () => ({ me: 'owner' }) } },
  '@/store/settingsStore': { useSettingsStore: { getState: () => ({ closeFriends: [] }) } },
  '@/utils/cloudflareApi': { getUploadUrl: async () => null, uploadToSignedUrl: async () => false },
  '@/lib/storyApi': mockApi,
};
const js = ts.transpileModule(fs.readFileSync('store/storyStore.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
  return mocks[id];
}, mod, mod.exports);
(async () => {
  const store = mod.exports.useStoryStore;
  const input = { kind: 'video', image: 'file:///poster.jpg', video: 'file:///clip.mov', audience: 'everyone' };
  privacy = false;
  assert.equal((await store.getState().addStory(input)).status, 'failed');
  assert.equal(uploads.length, 0);
  privacy = true;
  uploadFails = true;
  assert.equal((await store.getState().addStory(input)).status, 'failed');
  assert.deepEqual(store.getState().stories, {});
  uploadFails = false;
  created = { id: 'held-story', moderation: { status: 'review' } };
  assert.equal((await store.getState().addStory(input)).status, 'review');
  assert.deepEqual(store.getState().stories, {});
  created = { id: 'server-story' };
  const result = await store.getState().addStory(input);
  assert.equal(result.status, 'published');
  assert.equal(uploads.at(-1).uri, 'file:///clip.mov');
  assert.equal(uploads.at(-1).mimeType, 'video/quicktime');
  assert.equal(store.getState().storyById(result.id).remoteId, 'server-story');
  created = { id: 'music-story' };
  const musicStory = { ...input, music: { id: 'audius-track', title: 'Real track', artist: 'Artist', startTime: 7, duration: 12 }, videoVolume: 0.4, musicVolume: 0.8 };
  const musicResult = await store.getState().addStory(musicStory);
  assert.equal(musicResult.status, 'published');
  assert.equal(storyMixCalls.at(-1).trackId, 'audius-track');
  assert.equal(storyMixCalls.at(-1).options.musicStartMs, 7000);
  assert.equal(storyMixCalls.at(-1).options.musicDurationMs, 12000);
  assert.equal(storyMixCalls.at(-1).options.musicVolume, 0.8);
  assert.equal(uploads.at(-1).uri, 'file:///mixed-story.mp4', 'video story upload uses the soundtrack-mixed export');
  failStoryMix = true;
  created = { id: 'must-not-publish' };
  assert.equal((await store.getState().addStory(musicStory)).status, 'failed', 'a failed soundtrack mix blocks story publication');
  assert.notEqual(uploads.at(-1).uri, 'file:///clip.mov');
  failStoryMix = false;
  created = { id: 'server-story' };
  store.getState().toggleLike(result.id);
  store.getState().markSeen(result.id);
  assert.ok(calls.some((call) => call[0] === 'like' && call[1] === 'server-story'));
  assert.ok(calls.some((call) => call[0] === 'seen' && call[1] === 'server-story'));
  let finishDelete;
  deleteResponse = new Promise((resolve) => { finishDelete = resolve; });
  const deleting = store.getState().deleteStory(result.id);
  assert.equal(store.getState().storyById(result.id), null, 'story disappears while deletion is pending');
  feedRows = [{ id: 'server-story', username: 'owner', media_type: 'IMAGE', audience: 'EVERYONE', created_at: new Date().toISOString() }];
  await store.getState().syncFromServer();
  assert.equal(store.getState().storyById('server-story'), null, 'a refresh cannot reinsert a pending deletion');
  store.getState().receiveStory({ id: 'server-story', username: 'owner' });
  assert.equal(store.getState().storyById('server-story'), null, 'a socket event cannot reinsert a pending deletion');
  finishDelete(false);
  assert.equal(await deleting, false);
  assert.ok(store.getState().storyById(result.id));
  deleteResponse = undefined;
  deleteSucceeds = true;
  assert.equal(await store.getState().deleteStory(result.id), true);
  assert.equal(store.getState().storyById(result.id), null);
  await store.getState().syncFromServer();
  assert.equal(store.getState().storyById('server-story'), null, 'a stale refresh cannot reinsert a deleted story');
  positionSupported = false;
  const uploadsBeforePositionCheck = uploads.length;
  assert.equal((await store.getState().addStory({ kind: 'photo', image: 'file:///one.jpg', photoX: 0.2 })).status, 'failed');
  assert.equal(uploads.length, uploadsBeforePositionCheck, 'unsupported framing must not upload or publish');
  const draft = { uri: 'file:///draft.jpg', kind: 'photo', durationMs: 5000, itemCount: 1, texts: [{ id: 'a', text: 'Hello' }], photoX: 0.2 };
  await store.getState().addDraft(draft);
  assert.deepEqual(lastStored.drafts[0].texts, draft.texts);
  assert.equal(lastStored.drafts[0].photoX, 0.2);
  storageFails = true;
  await assert.rejects(() => store.getState().addDraft({ ...draft, uri: 'file:///failed.jpg' }));
  assert.equal(store.getState().drafts.some((item) => item.uri === 'file:///failed.jpg'), false);
  storageFails = false;
  console.log('Story publication checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
