const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, modules = {}) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in modules)) throw new Error(`Unexpected import: ${id}`);
    return modules[id];
  }, mod, mod.exports);
  return mod.exports;
}

const quality = load('lib/mockFeedVideo.ts');
const { feedPostFromRow } = load('lib/feed.ts', {
  './config': { API_BASE_URL: 'https://api.example.test', MEDIA_CDN_URL: '', isApiConfigured: true },
  './abortable': { abortable: (work) => work },
  './postPrivacy': { postPrivacyLabels: () => [] },
  './postDescription': { postDescription: (caption) => caption ?? '' },
  './session': { loadSession: async () => null },
  './media-auth': { getMediaAuthHeaders: () => undefined, setMediaAuthToken: () => {} },
});
const mappedPost = feedPostFromRow({ id: 'post', user_id: 'owner', username: 'owner', media_type: 'video', image_url: 'https://example.test/video.mp4', poster_url: 'https://example.test/video.mp4', created_at: '2026-01-01', carousel: [
  { media_type: 'video', image_key: 'second.mp4', poster_key: 'second.mp4' },
  { media_type: 'video', image_url: 'https://example.test/third.mp4', poster_url: 'https://example.test/poster.jpg' },
] });
assert.equal(mappedPost.media[0].thumbnail, undefined, 'a video URL is not used as its poster');
assert.equal(mappedPost.media[1].thumbnail, undefined, 'carousel videos also avoid video-as-image downloads');
assert.equal(mappedPost.media[2].thumbnail, 'https://example.test/poster.jpg', 'real posters remain available');
const { canReuseFeedVideoCache, feedVideoSource, nextFeedImageUris, nextFeedVideoToPrepare } = load('lib/media/feedPlayback.ts', {
  '@/lib/mockFeedVideo': quality,
});
const videoRow = (id, sensitive = false) => ({ id, type: 'post', post: { sensitive, media: [{ type: 'video' }] } });
const photoRow = (id) => ({ id, type: 'post', post: { media: [{ type: 'photo' }] } });
const feedRows = [videoRow('current'), photoRow('photo'), videoRow('next'), videoRow('later')];
assert.equal(nextFeedVideoToPrepare(feedRows, 'current', null, false, true), null, 'current video starts before the next video uses bandwidth');
assert.equal(nextFeedVideoToPrepare(feedRows, 'current', 'current', false, true), 'next', 'one nearby video is prepared after playback starts');
assert.equal(nextFeedVideoToPrepare(feedRows, 'current', 'current', true, true), null, 'data saver disables video preparation');
assert.equal(nextFeedVideoToPrepare(feedRows, 'current', 'current', false, false), null, 'autoplay off disables video preparation');
assert.equal(nextFeedVideoToPrepare(feedRows, null, 'current', false, true), null, 'background or unfocused Home prepares nothing');
assert.equal(nextFeedVideoToPrepare(feedRows, 'missing', 'current', false, true), null, 'an unknown visible row prepares nothing');
assert.equal(nextFeedVideoToPrepare([photoRow('current'), videoRow('sensitive', true), videoRow('safe')], 'current', null, false, true), 'safe', 'sensitive videos are never prepared before reveal');
assert.equal(nextFeedVideoToPrepare([photoRow('current'), photoRow('a'), photoRow('b'), videoRow('far')], 'current', null, false, true), null, 'preparation is bounded to the next two rows');
assert.equal(nextFeedVideoToPrepare([{ id: 'ai', type: 'ai' }, videoRow('next')], 'ai', null, false, true), 'next', 'a visible AI photo can prepare the next video');
const protectedSource = { uri: 'https://example.test/video.mp4?token=abc', headers: { Authorization: 'Bearer test' } };
assert.deepEqual(feedVideoSource(protectedSource, true), {
  uri: 'https://example.test/video.mp4?token=abc&quality=480', headers: { Authorization: 'Bearer test' },
});
assert.equal(feedVideoSource(protectedSource, false), protectedSource);
assert.equal(feedVideoSource('https://example.test/video.mp4', true), 'https://example.test/video.mp4?quality=480');
assert.equal(feedVideoSource('file:///video.mp4', true), 'file:///video.mp4');
assert.equal(feedVideoSource(123, true), 123);
assert.equal(feedVideoSource(null, true), null);
assert.equal(canReuseFeedVideoCache('https://cdn.example.test/video.mp4', false, 'https://api.example.test'), true);
assert.equal(canReuseFeedVideoCache(protectedSource, false, 'https://api.example.test'), false);
assert.equal(canReuseFeedVideoCache('https://cdn.example.test/video.mp4?token=secret', false, 'https://api.example.test'), false);
assert.equal(canReuseFeedVideoCache('https://api.example.test/media/post/video', false, 'https://api.example.test'), false);
assert.equal(canReuseFeedVideoCache('https://cdn.example.test/video.mp4', true, 'https://api.example.test'), false);
assert.equal(canReuseFeedVideoCache({ uri: 'https://cdn.example.test/video.mp4', drm: { type: 'widevine', licenseServer: 'https://example.test' } }, false, ''), false);

const posts = [
  { id: 'current', media: [{ type: 'image', url: 'current.jpg' }] },
  { id: 'video', media: [{ type: 'video', url: 'large-video.mp4', thumbnail: { uri: 'poster.jpg' } }] },
  { id: 'image', media: [{ type: 'image', url: 'next.jpg' }] },
  { id: 'later', media: [{ type: 'image', url: 'later.jpg' }] },
];
assert.deepEqual(nextFeedImageUris(posts, 'current'), ['poster.jpg', 'next.jpg']);
assert.deepEqual(nextFeedImageUris([posts[0], { ...posts[1], sensitive: true }, posts[2]], 'current'), ['next.jpg']);
assert.deepEqual(nextFeedImageUris([{ id: 'current' }, { id: 'video', media: [{ type: 'video', url: 'large-video.mp4' }] }], 'current'), []);
assert.deepEqual(nextFeedImageUris(posts, 'missing'), []);
assert.deepEqual(nextFeedImageUris([posts[0], { id: 'video', media: [{ type: 'video', url: 'video.mp4', thumbnail: { uri: 'video.mp4' } }] }], 'current'), []);

const { shouldPrepareReel, watchedReelCacheUrl, nextReelAudioSource } = load('lib/media/reelPlayback.ts');
const reel = { id: 'first', video: 'https://example.test/first.mp4' };
assert.equal(shouldPrepareReel(0, reel.id, null, false), true, 'the visible reel prepares immediately');
assert.equal(shouldPrepareReel(1, reel.id, null, false), false, 'neighbours wait for the current reel');
assert.equal(shouldPrepareReel(1, reel.id, 'first', false), true, 'neighbours can buffer after playback starts');
assert.equal(shouldPrepareReel(-1, 'next', 'first', false), true, 'a swipe retains the previous reel buffer');
assert.equal(shouldPrepareReel(2, 'next', 'first', false), false, 'farther reels do not compete for bandwidth');
assert.equal(shouldPrepareReel(1, reel.id, 'first', true), false, 'data saver avoids neighbour preloading');
assert.equal(watchedReelCacheUrl(reel, null, false, true), null, 'a fresh reel does not start a full download');
assert.equal(watchedReelCacheUrl(reel, 'first', false, true), reel.video, 'a mostly watched reel can be saved for reuse');
assert.equal(watchedReelCacheUrl(reel, 'first', true, true), null, 'data saver avoids full downloads');
assert.equal(watchedReelCacheUrl(reel, 'first', false, false), null, 'background screens do not start downloads');
assert.equal(watchedReelCacheUrl({ id: 'second', video: 123 }, 'second', false, true), null, 'local assets are not downloaded');
assert.equal(nextReelAudioSource('track-a', false, null), undefined, 'adjacent soundtrack waits');
assert.equal(nextReelAudioSource('track-a', true, null), 'track-a', 'active soundtrack loads');
assert.equal(nextReelAudioSource('track-a', false, 'track-a'), undefined, 'pause retains the loaded soundtrack');
assert.equal(nextReelAudioSource('track-a', true, 'track-a'), undefined, 'resume does not reload music');
assert.equal(nextReelAudioSource('track-b', true, 'track-a'), 'track-b', 'new track replaces the old one');
assert.equal(nextReelAudioSource(null, true, 'track-a'), null, 'removing music clears the old soundtrack');

// Exercise the visibility hook with focus and app-state changes, including
// viewability events delivered after the app has moved to the background.
let slots = [];
let cursor = 0;
let effects = [];
let focused = true;
let playing = null;
let onAppState;
const setPlaying = (id) => { playing = id; };
const react = {
  useState(initial) {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return [slots[index], (value) => { slots[index] = value; }];
  },
  useRef(initial) {
    const index = cursor++;
    if (!(index in slots)) slots[index] = { current: initial };
    return slots[index];
  },
  useEffect(callback, deps) {
    const index = cursor++;
    const old = slots[index];
    if (!old || deps.some((dep, i) => !Object.is(dep, old.deps[i]))) {
      effects.push(() => { old?.cleanup?.(); slots[index] = { deps, cleanup: callback() }; });
    }
  },
};
const { useVideoVisibility } = load('lib/hooks/useVideoVisibility.ts', {
  react,
  '@react-navigation/native': { useIsFocused: () => focused },
  'react-native': { AppState: { currentState: 'active', addEventListener: (_type, fn) => { onAppState = fn; return { remove() {} }; } } },
  '@/store/feedVideoStore': { useFeedVideoStore: (select) => select({ setPlaying }) },
});
function render() {
  cursor = 0;
  effects = [];
  const value = useVideoVisibility();
  effects.forEach((effect) => effect());
  return value;
}
let visibility = render();
assert.equal(visibility.viewabilityConfig.minimumViewTime, 100);
assert.equal(visibility.viewabilityConfig.viewAreaCoveragePercentThreshold, 60, 'tall cards play when they cover most of the viewport');
assert.equal(visibility.viewabilityConfig.itemVisiblePercentThreshold, undefined, 'a tall card that is taller than the screen can still count as visible');
visibility.onViewableItemsChanged({ viewableItems: [{ item: { id: 'one' } }] });
assert.equal(playing, 'one');
assert.equal(render().visibleId, 'one');
onAppState('background');
assert.equal(playing, null);
visibility.onViewableItemsChanged({ viewableItems: [{ item: { id: 'two' } }] });
assert.equal(playing, null);
onAppState('active');
assert.equal(playing, 'two');
assert.equal(render().visibleId, 'two');
focused = false;
visibility = render();
assert.equal(playing, null);
onAppState('active');
assert.equal(playing, null);
focused = true;
render();
assert.equal(playing, 'two');
console.log('Feed playback source, prefetch and visibility checks passed');
