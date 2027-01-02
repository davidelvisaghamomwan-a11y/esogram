const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function load(path, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}

const storyDuration = load('lib/storyDuration.ts', {});
const { storyPlaybackDuration, PHOTO_STORY_MS, VIDEO_STORY_MAX_MS } = load('lib/storyPlayback.ts', {
  './storyDuration': storyDuration,
});
assert.equal(PHOTO_STORY_MS, 15000);
assert.equal(VIDEO_STORY_MAX_MS, 60000);
assert.equal(storyPlaybackDuration({ kind: 'photo' }), 15000, 'photos hold for 15 seconds by default');
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 15000 }), 15000, 'a 15 second photo holds for 15 seconds');
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 15000, music: { duration: 7 } }), 15000);
assert.equal(storyPlaybackDuration({ kind: 'text' }), 15000, 'text stories hold for 15 seconds');
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 8000 }), 15000, 'a stale saved duration does not shorten a photo');
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 5000 }), 15000, 'old 5s photos hold for 15 seconds');
assert.equal(storyPlaybackDuration({ kind: 'text', durationMs: 3000 }), 15000, 'old 3s text stories hold for 15 seconds');
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 0 }), 15000, 'an invalid duration falls back to 15 seconds');
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 60000 }), 60000);
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 12000 }), 12000);
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 90000 }), 60000, 'a long video is capped at 60 seconds');
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 90000 }, 45000), 45000, 'the actual video length is used when known');
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 90000 }, 120000), 60000, 'an actual video over 60 seconds is capped');
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: NaN }), 60000);
assert.equal(storyPlaybackDuration({ kind: 'boomerang', durationMs: 3000 }), 3000);
assert.equal(storyPlaybackDuration({ kind: 'boomerang', durationMs: 15000 }), 3000);
const { validateMedia } = load('lib/uploads.ts', {
  'react-native': { Platform: { OS: 'web' } },
  'expo-image-picker': {}, 'expo-video-thumbnails': {},
  './config': {}, './session': {}, './api': {},
});
const video = { kind: 'video', uri: 'original.mp4', fileName: 'original.mp4', mimeType: 'video/mp4', width: 100, height: 100, fileSize: 100, durationMs: 72000 };
assert.equal(validateMedia(video), 'tooLong');
assert.equal(validateMedia(video, { allowLongVideo: true }), null);
assert.equal(validateMedia({ ...video, fileSize: 61 * 1024 * 1024 }, { allowLongVideo: true }), 'tooLarge');
assert.equal(validateMedia({ ...video, mimeType: 'video/bad' }, { allowLongVideo: true }), 'unsupportedType');
console.log('Story playback: photos and text always 15s, videos actual length capped at 60s');
