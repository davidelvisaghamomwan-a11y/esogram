const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const source = readFileSync('lib/media/publishReel.ts', 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const ducking = {};
new Function('exports', ts.transpileModule(readFileSync('lib/media/musicDucking.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(ducking);

for (const { musicMuted, loopToFit } of [
  { musicMuted: false, loopToFit: false },
  { musicMuted: true, loopToFit: false },
  { musicMuted: false, loopToFit: true },
]) {
  test(`Reel with Sound ${musicMuted ? 'muted' : 'on'} ${loopToFit ? '(short soundtrack)' : ''} uploads the mix and plays it only once`, async () => {
    const original = { kind: 'video', uri: 'file:///original.mp4', durationMs: 8000 };
    const mixedUri = 'file:///mixed.mp4';
    const mixCalls = [], uploads = [], posts = [];
    const dependencies = {
      '@/lib/media/musicDucking': ducking,
      '@/lib/api': { createPost: async (post) => posts.push(post) },
      '@/lib/media': { optimizeMedia: async () => ({ media: original }), makeLowQualityVideo: async () => null, makeReelVariantVideo: async () => null },
      '@/lib/media/postPhoto': { preparePostMedia: async () => original },
      '@/lib/media/mixVideoAudio': {
        mixVideoAudio: async (...args) => {
          mixCalls.push(args);
          return { uri: mixedUri, durationMs: 8000 };
        },
      },
      '@esogram/audio-mixer': {},
      '@/lib/uploads': {
        validateMedia: () => null,
        uploadMedia: async ({ uri }) => { uploads.push(uri); return { key: 'reel.mp4' }; },
      },
    };
    const exports = {};
    new Function('require', 'exports', js)((id) => dependencies[id], exports);
    await exports.publishVideoReel({
      media: original,
      music: { id: 'song', title: 'Song', artist: 'Artist', startTime: loopToFit ? 0 : 1, trackDuration: loopToFit ? 2 : 30, loopToFit },
      caption: '', signal: new AbortController().signal, onProgress() {}, onPublish() {},
      videoVolume: 0.75, musicVolume: 0.4, musicMuted,
    });
    assert.deepEqual(mixCalls, [[original.uri, 'song', {
      musicStartMs: loopToFit ? 0 : 1000, musicDurationMs: 8000, videoDurationMs: 8000,
      ...(loopToFit ? { loopMusic: true } : {}),
      videoVolume: 0.75, musicVolume: musicMuted ? 0 : 0.4, musicDucking: undefined,
    }]]);
    assert.deepEqual(uploads, [mixedUri]);
    assert.equal(posts[0].audio.id, 'song');
    assert.equal(posts[0].videoVolume, 1, 'embedded mix is not reduced again');
    assert.equal(posts[0].musicVolume, 0, 'viewer does not add a separate copy of the same song');
    assert.equal(posts[0].musicMuted, musicMuted);
  });
}

test('reel music ducks under a timed voiceover and the voice is mixed onto that result', async () => {
  const original = { kind: 'video', uri: 'file:///original.mp4', durationMs: 8000 };
  const musicCalls = [], voiceCalls = [], uploads = [], posts = [];
  const dependencies = {
    '@/lib/media/musicDucking': ducking,
    '@/lib/api': { createPost: async (post) => posts.push(post) },
    '@/lib/media': { optimizeMedia: async () => ({ media: original }), makeLowQualityVideo: async () => null, makeReelVariantVideo: async () => null },
    '@/lib/media/postPhoto': { preparePostMedia: async () => original },
    '@/lib/media/mixVideoAudio': { mixVideoAudio: async (...args) => { musicCalls.push(args); return { uri: 'file:///music.mp4', durationMs: 8000 }; } },
    '@esogram/audio-mixer': { default: { mix: async (...args) => { voiceCalls.push(args); return { uri: 'file:///voiced.mp4', durationMs: 8000 }; } } },
    '@/lib/uploads': { validateMedia: () => null, uploadMedia: async ({ uri }) => { uploads.push(uri); return { key: 'reel.mp4' }; } },
  };
  const exports = {};
  new Function('require', 'exports', js)((id) => dependencies[id], exports);
  await exports.publishVideoReel({
    media: original, music: { id: 'song', title: 'Song', artist: 'Artist', startTime: 1, trackDuration: 30 },
    caption: '', signal: new AbortController().signal, onProgress() {}, onPublish() {},
    videoVolume: 0.75, musicVolume: 0.4, duckingEnabled: true,
    voiceover: { uri: 'file:///voice.m4a', startMs: 2000, sourceStartMs: 500, durationMs: 3000, volume: 0.6 },
  });
  assert.deepEqual(musicCalls[0][2].musicDucking, { startMs: 2000, endMs: 5000, gain: 0.3 });
  assert.deepEqual(voiceCalls, [['file:///music.mp4', 'file:///voice.m4a', {
    musicStartMs: 500, musicDelayMs: 2000, musicDurationMs: 3000, videoDurationMs: 8000,
    videoVolume: 1, musicVolume: 0.6,
  }]]);
  assert.deepEqual(uploads, ['file:///voiced.mp4']);
  assert.equal(posts[0].videoVolume, 1);
  assert.equal(posts[0].musicVolume, 0);
});
