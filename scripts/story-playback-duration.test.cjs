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

const { storyPlaybackDuration } = load('lib/storyPlayback.ts', {});
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 60000 }), 60000);
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 15000 }), 10000, 'photos hold for 10 seconds');
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 15000, music: { duration: 7 } }), 10000);
assert.equal(storyPlaybackDuration({ kind: 'photo', durationMs: 5000 }), 10000);
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 12000 }), 12000);
assert.equal(storyPlaybackDuration({ kind: 'boomerang', durationMs: 3000 }), 3000);
assert.equal(storyPlaybackDuration({ kind: 'boomerang', durationMs: 15000 }), 3000);
assert.equal(storyPlaybackDuration({ kind: 'photo', music: { duration: 7 } }), 10000);
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: 90000 }), 60000);
assert.equal(storyPlaybackDuration({ kind: 'video', durationMs: NaN }), 15000);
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
console.log('Story playback respects saved duration and Post keeps video duration and upload limits');
