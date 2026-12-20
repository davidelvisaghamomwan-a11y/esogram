const assert = require('node:assert/strict');
const fs = require('node:fs');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const host = tag => ({ children, accessibilityLabel }) => React.createElement(tag, { 'aria-label': accessibilityLabel }, children);
const native = {
  View: host('div'), Text: host('span'), Pressable: host('button'), ScrollView: host('div'),
  Modal: ({ visible, children }) => visible ? React.createElement('div', null, children) : null,
  Platform: { OS: 'web' }, Share: { share: async () => {} },
  useWindowDimensions: () => ({ width: 360, height: 800 }),
  StyleSheet: { create: value => value, hairlineWidth: 1, absoluteFill: {} },
};
const cached = [];
const feedVideoState = {
  isMutedGlobal: true,
  rememberPost: post => cached.push(post),
  toggleMute: () => { feedVideoState.isMutedGlobal = !feedVideoState.isMutedGlobal; },
};
const useFeedVideoStore = (selector) => selector(feedVideoState);
useFeedVideoStore.getState = () => feedVideoState;
const MuteButton = ({ muted, onPress, label }) => React.createElement('button', { 'aria-label': label, 'data-muted': String(muted), onClick: onPress });
const js = ts.transpileModule(fs.readFileSync('components/feed/AiCharacterPostCard.tsx', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'react' || id === 'react/jsx-runtime') return require(id);
  if (id === 'react-native') return native;
  if (id === '@/components/SmartPressable') return { SmartPressable: native.Pressable };
  if (id === '@/components/posts/PostHeader') return { PostHeader: host('header') };
  if (id === '@/components/posts/PostAudioRow') return { PostAudioRow: host('audio') };
  if (id === '@/store/feedVideoStore') return { useFeedVideoStore };
  if (id === '@/components/posts/MuteButton') return { MuteButton };
  if (id === '@/lib/layout') return { feedMediaHeight: () => 640, mediaAspectRatio: () => 0.8 };
  if (id === '@/lib/feedReelOpen') return { prepareFeedReelOpen: () => {} };
  if (id === '@expo/vector-icons') return { Ionicons: host('i') };
  if (id === 'expo-image') return { Image: host('div') };
  if (id === 'expo-video') return { useVideoPlayer: () => ({}), VideoView: host('div') };
  if (id === 'expo-router') return { useRouter: () => ({ push() {} }) };
  if (id === '@/components/Icon') return { Icon: host('i') };
  if (id === '@/components/comments/CommentText') return { CommentText: ({ text }) => React.createElement('span', null, text) };
  if (id === '@/lib/theme') return { useTheme: () => ({}) };
  if (id === '@/lib/feed') return { setPostLiked: async () => {}, setPostSaved: async () => {} };
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => true };
  if (id === '@/store/feedStore') return { useFeedStore: { getState: () => ({ loadSaved: async () => {} }) } };
  if (id === '@/lib/profileQueries') return {
    partialProfileFromAuthor: (profile) => profile,
    profileRoute: (profile) => `/profile/${encodeURIComponent(profile.username)}`,
    usePrefetchProfile: () => () => {},
  };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);

const character = { id: 'c', handle: 'nova', name: 'Nova' };
const post = { id: 'p', character_id: 'c', author_name: 'Nova', body: 'A new text update', created_at: '2026-12-17T12:00:00Z', replies: [] };
const html = renderToStaticMarkup(React.createElement(mod.exports.AiCharacterPostCard, { post, author: character, isVisible: true }));
assert.match(html, /A new text update/);
assert.match(html, /aria-label="Comments"/);
assert.match(html, /aria-label="Like"/);
assert.match(html, /aria-label="Save"/);
const empty = renderToStaticMarkup(React.createElement(mod.exports.AiCharacterPostCard, { post: { ...post, body: ' ' }, author: character, isVisible: true }));
assert.equal(empty, '');
const albumHtml = renderToStaticMarkup(React.createElement(mod.exports.AiCharacterPostCard, {
  post: { ...post, id: 'album', media_urls: ['https://example.test/a.jpg', 'https://example.test/b.jpg'] }, author: character, isVisible: true,
}));
assert.match(albumHtml, /1\/2/);
assert.doesNotMatch(albumHtml, /Next photo|Previous photo/, 'carousel photos have no arrow buttons');
const videoHtml = renderToStaticMarkup(React.createElement(mod.exports.AiCharacterPostCard, {
  post: { ...post, id: 'clip', audio_id: 'audio-original-clip', audio_name: 'Original audio', audio_artist: 'nova', media_type: 'video', media_url: 'https://example.test/video.mp4' }, author: character, isVisible: true,
}));
assert.match(videoHtml, /aria-label="Turn sound on"/, 'AI video cards have a sound button');
// Exercise the real comment button handler for a text-only post.
const updates = [];
const requests = [];
const routes = [];
let failLike = false;
let videoEffects;
const videoCalls = [];
const player = { play: () => videoCalls.push('play'), pause: () => videoCalls.push('pause') };
const simulated = { exports: {} };
const fakeJsx = (type, props) => ({ type, props: props ?? {} });
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'react') return { ...React, useState: initial => [initial, value => updates.push(value)], useRef: initial => ({ current: initial }), useEffect(effect) { videoEffects?.push(effect); }, useLayoutEffect(effect) { videoEffects?.unshift(effect); } };
  if (id === 'react/jsx-runtime') return { jsx: fakeJsx, jsxs: fakeJsx };
  if (id === 'react-native') return native;
  if (id === '@/components/SmartPressable') return { SmartPressable: native.Pressable };
  if (id === '@/components/posts/PostHeader') return { PostHeader: host('header') };
  if (id === '@/components/posts/PostAudioRow') return { PostAudioRow: host('audio') };
  if (id === '@/store/feedVideoStore') return { useFeedVideoStore };
  if (id === '@/components/posts/MuteButton') return { MuteButton: ({ muted, onPress, label }) => ({ type: 'button', props: { accessibilityLabel: label, muted, onClick: onPress } }) };
  if (id === '@/lib/layout') return { feedMediaHeight: () => 640, mediaAspectRatio: () => 0.8 };
  if (id === '@/lib/feedReelOpen') return { prepareFeedReelOpen: () => {} };
  if (id === '@expo/vector-icons') return { Ionicons: host('i') };
  if (id === 'expo-image') return { Image: host('div') };
  if (id === 'expo-video') return { useVideoPlayer: () => player, VideoView: host('div') };
  if (id === 'expo-router') return { useRouter: () => ({ push(route) { routes.push(route); } }) };
  if (id === '@/components/Icon') return { Icon: host('i') };
  if (id === '@/components/comments/CommentText') return { CommentText: host('span') };
  if (id === '@/lib/theme') return { useTheme: () => ({}) };
  if (id === '@/lib/feed') return { setPostLiked: async (...args) => { requests.push(['like', ...args]); if (failLike) throw Error('offline'); }, setPostSaved: async (...args) => requests.push(['save', ...args]) };
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => true };
  if (id === '@/store/feedStore') return { useFeedStore: { getState: () => ({ loadSaved: async () => {} }) } };
  if (id === '@/lib/profileQueries') return {
    partialProfileFromAuthor: (profile) => profile,
    profileRoute: (profile) => `/profile/${encodeURIComponent(profile.username)}`,
    usePrefetchProfile: () => () => {},
  };
  throw new Error(`Unexpected import ${id}`);
}, simulated, simulated.exports);
function find(node, label) {
  if (!node || typeof node !== 'object') return undefined;
  if (Array.isArray(node)) {
    for (const child of node) {
      const match = find(child, label);
      if (match) return match;
    }
    return undefined;
  }
  if (node.props?.accessibilityLabel === label || node.props?.label === label) return node;
  const children = node.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const match = find(child, label);
    if (match) return match;
  }
}
function collect(node, predicate, found = []) {
  if (!node || typeof node !== 'object') return found;
  if (Array.isArray(node)) {
    for (const child of node) collect(child, predicate, found);
    return found;
  }
  if (predicate(node)) found.push(node);
  const children = node.props?.children;
  for (const child of Array.isArray(children) ? children : [children]) collect(child, predicate, found);
  return found;
}
const videoMuted = tree => collect(tree, node => typeof node.type === 'function' && node.type.name === 'AiCharacterVideo')[0]?.props.muted;
const tree = simulated.exports.AiCharacterPostCard({ post, author: character, isVisible: true });
find(tree, 'Comments').props.onPress();
assert.deepEqual(updates, [true], 'existing character replies open in their sheet');
assert.deepEqual(routes, []);
(async () => {
  find(tree, 'Like').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  find(tree, 'Save').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, [['like', 'p', true], ['save', 'p', true]]);
  updates.length = 0;
  failLike = true;
  find(tree, 'Like').props.onPress();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(updates.includes(false), 'a failed like restores its original state');
  assert.ok(updates.some(value => typeof value === 'string' && value.includes('Try again')), 'a failed action tells the user');
  failLike = false;
  requests.length = 0;
  const photoPost = { ...post, id: 'photo', media_url: 'https://example.test/photo.jpg' };
  const photo = simulated.exports.AiCharacterPostCard({ post: photoPost, author: character, isVisible: true });
  await find(photo, 'Photo by Nova. Like photo').props.onPress();
  assert.deepEqual(requests, [['like', 'photo', true]]);
  assert.deepEqual(routes, [], 'liking a photo stays on the feed');
  const likedPhoto = simulated.exports.AiCharacterPostCard({ post: { ...photoPost, liked_by_me: true }, author: character, isVisible: true });
  await find(likedPhoto, 'Photo by Nova. Liked').props.onPress();
  assert.equal(requests.length, 1, 'another photo tap does not unlike it');
  const photos = Array.from({ length: 5 }, (_, i) => `https://example.test/photo-${i}.jpg`);
  const album = simulated.exports.AiCharacterPostCard({ post: { ...photoPost, media_urls: photos }, author: character, isVisible: true });
  for (let i = 0; i < photos.length; i += 1) {
    const slide = find(album, `Photo ${i + 1} of 5 by Nova. Like photo`);
    assert.ok(slide, `photo ${i + 1} is rendered`);
    assert.equal(slide.props.children.props.source.uri, photos[i]);
  }
  assert.equal(find(album, 'Next photo'), undefined, 'carousel has no next arrow button');
  assert.equal(find(album, 'Previous photo'), undefined, 'carousel has no previous arrow button');
  await find(album, 'Photo 3 of 5 by Nova. Like photo').props.onPress();
  assert.deepEqual(requests.at(-1), ['like', 'photo', true], 'tapping a carousel photo still likes the post');
  find(photo, 'Comments').props.onPress();
  const header = collect(photo, node => node.props?.onOpenProfile)[0];
  assert.equal(header.props.post.author.username, 'nova');
  header.props.onOpenProfile();
  const videoPost = { ...post, id: 'clip', audio_id: 'audio-original-clip', audio_name: 'Original audio', audio_artist: 'nova', media_type: 'video', media_url: 'https://example.test/video.mp4' };
  const video = simulated.exports.AiCharacterPostCard({ post: videoPost, author: character, isVisible: true });
  assert.equal(collect(video, node => node.props?.onOpenProfile)[0].props.post.audio.id, 'audio-original-clip');
  const visibleVideo = collect(video, node => node.type === simulated.exports.AiCharacterVideo)[0];
  const offscreenCard = simulated.exports.AiCharacterPostCard({ post: videoPost, author: character, isVisible: false });
  const offscreenVideo = collect(offscreenCard, node => node.type === simulated.exports.AiCharacterVideo)[0];
  videoEffects = [];
  visibleVideo.type(visibleVideo.props);
  const cleanups = videoEffects.map(effect => effect());
  assert.deepEqual(videoCalls, ['play']);
  cleanups.forEach(cleanup => cleanup?.());
  assert.deepEqual(videoCalls, ['play', 'pause'], 'leaving the row pauses the outgoing video before the next card starts');
  videoEffects = [];
  offscreenVideo.type(offscreenVideo.props);
  videoEffects.forEach(effect => effect());
  videoEffects = undefined;
  assert.equal(videoCalls.filter(call => call === 'play').length, 1, 'an offscreen AI video never starts');

  const musicPhoto = { ...photoPost, audio_id: 'track', audio_name: 'Song', audio_artist: 'Artist' };
  for (const isVisible of [true, false]) {
    const card = simulated.exports.AiCharacterPostCard({ post: musicPhoto, author: character, isVisible });
    const [soundtrack] = collect(card, node => node.props?.playable === true);
    assert.equal(soundtrack.props.audio.id, 'track');
    assert.equal(soundtrack.props.active, isVisible, 'photo soundtrack follows the same visibility gate');
  }
  assert.equal(collect(photo, node => node.props?.playable === true).length, 0, 'photo without music has no player');
  assert.equal(collect(video, node => node.props?.playable === true).length, 0, 'video credit never starts a second player');
  assert.equal(videoMuted(video), true, 'AI video starts muted like other feed videos');
  find(video, 'Turn sound on').props.onPress();
  assert.equal(feedVideoState.isMutedGlobal, false, 'the sound button turns feed sound on');
  const loudVideo = simulated.exports.AiCharacterPostCard({ post: videoPost, author: character, isVisible: true });
  assert.equal(videoMuted(loudVideo), false, 'AI video plays sound when the feed sound is on');
  find(loudVideo, 'Turn sound off').props.onPress();
  assert.equal(feedVideoState.isMutedGlobal, true, 'the sound button turns feed sound off again');
  find(video, 'Video by Nova. Open Reel').props.onPress();
  assert.deepEqual(routes, ['/post/photo/comments', '/profile/nova', '/reel/clip']);
  assert.equal(cached[0].id, 'clip');
  assert.equal(cached[0].media[0].type, 'video');
  assert.equal(cached[0].media[0].url, 'https://example.test/video.mp4');
  console.log('Character cards passed persistent actions and photo, profile, comment and Reel tap checks');
})().catch(error => { console.error(error); process.exitCode = 1; });
