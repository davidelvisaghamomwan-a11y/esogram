const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const start = editor.indexOf('  const renderMixedSlide = useCallback(');
const end = editor.indexOf('\n  const saveFilesToDevice =', start);
assert.ok(start >= 0 && end > start);
const source = ts.transpileModule(`${editor.slice(start, end)}\nreturn renderMixedSlide;`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const postStart = editor.indexOf('  const post = useCallback(');
const postEnd = editor.indexOf('// One shared export pipeline for Post and Download', postStart);
const videoVolumeExpression = editor.slice(postStart, postEnd).match(/videoVolume:\s*([^,\n]+),/);
assert.ok(videoVolumeExpression, 'Post metadata supplies videoVolume');
const postVolume = new Function('soundCues', 'voiceover', 'videoVolume', `return (${videoVolumeExpression[1]});`);

function fixture({ voiceover = null, keepOriginalSound = true, videoVolume = 1, cues = [], story = false } = {}) {
  const calls = [];
  const clips = [0, 1].map((i) => ({ id: `clip${i}`, uri: `file:///${i}.mp4`, type: 'video', start: 0, end: 5 }));
  const state = { clips, speed: 1, texts: [], stickers: [] };
  const deps = {
    useCallback: (fn) => fn, mixedSlideSpan: (_clips, index) => ({ start: index * 5, end: index * 5 + 5 }),
    clipOutputDuration: () => 5, effectiveClipSpeed: () => 1, localSlideLayers: () => [],
    photoRatioForClip: () => 1, PHOTO_EXPORT_WIDTH: 1080, captureEditedPhoto: async () => 'file:///photo.jpg',
    exportEditedVideo: async (value) => ({ uri: value.clips[0].uri, type: 'video' }),
    voiceover, keepOriginalSound, videoVolume, videoOverlays: [], previewSoundCues: cues, soundCues: cues,
    AudioMixer: { mix: async (uri, _voiceUri, opts) => {
      calls.push({ kind: 'voice', uri, opts });
      return { uri: `voice:${uri}`, durationMs: opts.videoDurationMs };
    } },
    mixTimelineSoundEffects: async (opts) => {
      calls.push({ kind: 'effects', opts });
      return { uri: `effects:${opts.uri}`, durationMs: opts.durationMs };
    },
  };
  const render = new Function(...Object.keys(deps), source)(...Object.values(deps));
  return { state, calls, render: (i) => render(state, i, new AbortController(), () => {}, false, story ? [] : undefined) };
}
const voiceover = { uri: 'file:///voice.m4a', startMs: 6000, sourceStartMs: 500, durationMs: 2000, volume: 0.7 };

test('muted original stays muted on every Story slide while the voice remains audible', async () => {
  const f = fixture({ voiceover, keepOriginalSound: false, videoVolume: 0.4, story: true });
  await f.render(0); await f.render(1);
  assert.equal(f.calls[0].kind, 'effects');
  assert.equal(f.calls[0].opts.cameraGain, 0);
  assert.equal(f.calls[0].opts.ensureGain, true);
  assert.equal(f.calls[1].kind, 'voice');
  assert.equal(f.calls[1].opts.videoVolume, 0);
  assert.equal(f.calls[1].opts.musicVolume, 0.7);
  assert.equal(f.calls[1].opts.musicStartMs, 500);
  assert.equal(f.calls[1].opts.musicDelayMs, 1000);
});

test('voice and original levels are baked once, with and without sound effects', async () => {
  for (const cues of [[], [{ id: 'cue', startMs: 7000 }]]) {
    const f = fixture({ voiceover, keepOriginalSound: true, videoVolume: 0.4, cues });
    await f.render(0); await f.render(1);
    const first = f.calls.find((call) => call.kind === 'effects' && call.opts.offsetMs === 0);
    const mixedVoice = f.calls.find((call) => call.kind === 'voice');
    assert.equal(first.opts.cameraGain, 0.4);
    assert.equal(mixedVoice.opts.videoVolume, 0.4);
    assert.equal(mixedVoice.opts.musicVolume, 0.7);
    const afterVoice = f.calls.find((call) => call.kind === 'effects' && call.opts.offsetMs === 5000);
    if (cues.length) assert.equal(afterVoice.opts.cameraGain, 1);
    else assert.equal(afterVoice, undefined);
    assert.equal(postVolume(cues, voiceover, 0.4), 1);
  }
});

test('an unedited post keeps its playback volume without forcing a mix', async () => {
  const f = fixture({ videoVolume: 0.4 });
  await f.render(0);
  assert.deepEqual(f.calls, []);
  assert.equal(postVolume([], null, 0.4), 0.4);
});

test('original audio can be muted after the sound-effect timeline limit', async () => {
  const compile = (path) => ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const sound = { exports: {} };
  new Function('module', 'exports', compile('lib/media/timelineSoundEffects.ts'))(sound, sound.exports);
  const mixed = { exports: {} };
  const calls = [];
  const imports = {
    '@esogram/audio-mixer': { default: { mix: async (uri, _sound, options) => {
      calls.push(options); return { uri: `mixed:${uri}`, durationMs: options.videoDurationMs };
    } } },
    'expo-crypto': { randomUUID: () => 'synthetic' },
    'expo-file-system': {}, 'react-native': { Platform: { OS: 'web' } },
    './timelineSoundEffects': sound.exports,
  };
  new Function('require', 'module', 'exports', compile('lib/media/mixTimelineSoundEffects.ts'))(
    (id) => { if (!(id in imports)) throw Error(id); return imports[id]; }, mixed, mixed.exports,
  );
  const result = await mixed.exports.mixTimelineSoundEffects({ uri: 'file:///video.mp4', durationMs: 5000,
    offsetMs: 70000, cameraGain: 0, cues: [], ensureGain: true, signal: new AbortController().signal });
  assert.equal(result.uri, 'mixed:file:///video.mp4');
  assert.equal(calls[0].videoVolume, 0);
  assert.ok(calls[0].musicDurationMs > 0);
});
