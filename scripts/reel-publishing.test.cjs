const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const transpile = (path, mocks) => {
  const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', output)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import: ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
};
let calls = [];
let failUpload = false;
let failVariant = false;
let generatedPoster = null;
let produceVariants = false;
const picked = { uri: 'local-video', kind: 'video', fileName: 'video.mp4', mimeType: 'video/mp4', width: 720, height: 1280, fileSize: 1024, durationMs: 5000 };
const mocks = {
  '@/lib/media/musicDucking': { musicDuckingWindow: () => undefined },
  '@/lib/api': { createPost: async (input) => { calls.push(['create', input]); return { row: { id: 'server-id' }, mocked: false }; } },
  '@/lib/media': { DEFAULT_QUALITY: 'balanced', makeReelVariantVideo: async (media, quality) => {
    if (failVariant) throw new Error('encoder failed');
    if (!produceVariants) return null;
    calls.push(['variant', media.uri, quality]);
    return { ...media, uri: `variant-${quality}`, fileName: `variant-${quality}.mp4` };
  }, makeLowQualityVideo: async () => null, optimizeMedia: async (media) => { calls.push(['optimize', media.uri]); return { media, poster: generatedPoster, metadata: { kind: 'video' } }; } },
  '@/lib/media/postPhoto': { preparePostMedia: async () => picked },
  '@/lib/media/mixTimelineSoundEffects': { mixTimelineSoundEffects: async (options) => { calls.push(['effects-mix', options]); return { uri: 'effects-video', durationMs: options.durationMs }; } },
  '@/lib/media/mixVideoAudio': { mixVideoAudio: async (uri, trackId, options) => { calls.push(['mix', uri, trackId, options]); return { uri: 'mixed-video', durationMs: options.videoDurationMs }; } },
  '@esogram/audio-mixer': { __esModule: true, default: { mix: async (uri, voiceUri, options) => { calls.push(['voice-mix', uri, voiceUri, options]); return { uri: 'voiced-video', durationMs: options.videoDurationMs }; } } },
  '@/lib/uploads': {
    validateMedia: (media, options) => media.durationMs > 60000 && !options?.allowLongVideo ? 'tooLong' : null,
    uploadMedia: async (media) => { calls.push(['upload', media.uri]); if (failUpload === true || failUpload === media.uri) throw new Error('network error'); return { key: `post/user/${media.fileName}`, url: `https://local.test/${media.fileName}`, mocked: false }; },
  },
};
const { publishVideoReel } = transpile('lib/media/publishReel.ts', mocks);
const base = { media: { uri: 'local-video', type: 'video', width: 720, height: 1280 }, cover: 'chosen-cover', caption: 'Hello #world', locationId: 'place-123', taggedUsers: [{ username: 'target', x: 0.5, y: 0.5 }], music: { id: 'track', title: 'Song', artist: 'Artist' }, signal: new AbortController().signal, onProgress: () => {}, onPublish: () => calls.push(['publishing']) };
(async () => {
  const response = await publishVideoReel(base);
  assert.equal(response.row.id, 'server-id');
  assert.deepEqual(calls.map((c) => c[0]), ['optimize', 'mix', 'upload', 'upload', 'publishing', 'create']);
  assert.equal(calls[1][2], 'track');
  assert.equal(calls[2][1], 'mixed-video', 'the soundtrack-mixed file is uploaded, not the silent original');
  const payload = calls.at(-1)[1];
  assert.equal(payload.mediaType, 'video');
  assert.equal(payload.imageKey, 'post/user/esogram-reel-mixed.mp4');
  assert.equal(payload.posterKey, 'post/user/reel-cover.jpg');
  assert.equal(payload.locationId, 'place-123');
  assert.deepEqual(payload.tags, ['world']);
  assert.deepEqual(payload.taggedUsers, base.taggedUsers);
  assert.equal(payload.audio.id, 'track');
  calls = [];
  let renderedUri;
  const soundCues = [{ id: 'cue', soundId: 'pop', startMs: 1200, gain: 0.7 }];
  await publishVideoReel({ ...base, soundCues, videoVolume: 0,
    voiceover: { uri: 'voice', durationMs: 2500, volume: 0.8 },
    onRenderedMedia: (uri) => { renderedUri = uri; } });
  assert.deepEqual(calls.map(([type]) => type), ['optimize', 'mix', 'voice-mix', 'effects-mix', 'upload', 'upload', 'publishing', 'create']);
  assert.deepEqual(calls[3][1], { uri: 'voiced-video', durationMs: 5000, cameraGain: 1, cues: soundCues, signal: base.signal });
  assert.equal(calls[4][1], 'effects-video');
  assert.equal(renderedUri, 'effects-video');
  assert.equal(calls.at(-1)[1].videoVolume, 1);
  assert.equal(calls.at(-1)[1].musicVolume, 0);

  calls = []; produceVariants = true;
  await publishVideoReel({ ...base, soundCues, voiceover: { uri: 'voice', durationMs: 2500, volume: 0.8 } });
  assert.deepEqual(calls.filter(([type]) => type === 'variant'), [
    ['variant', 'effects-video', 720], ['variant', 'effects-video', 360],
  ]);
  assert.deepEqual(calls.filter(([type]) => type === 'upload').map(([, uri]) => uri),
    ['variant-720', 'variant-360', 'chosen-cover']);
  assert.equal(calls.at(-1)[1].imageKey, 'post/user/variant-720.mp4');
  assert.equal(calls.at(-1)[1].lowKey, 'post/user/variant-360.mp4');
  produceVariants = false;

  calls = []; failVariant = true;
  await assert.rejects(() => publishVideoReel(base), /could not be converted/);
  assert.ok(!calls.some((c) => c[0] === 'upload' || c[0] === 'create'), 'failed encoder must not publish the original');
  failVariant = false;
  calls = []; failUpload = true;
  await assert.rejects(() => publishVideoReel(base), /network error/);
  assert.ok(!calls.some((c) => c[0] === 'create'), 'failed upload must not publish a row');
  calls = []; failUpload = 'generated-poster';
  generatedPoster = { ...picked, uri: 'generated-poster', kind: 'image', fileName: 'poster.jpg', mimeType: 'image/jpeg' };
  await publishVideoReel({ ...base, cover: null });
  assert.equal(calls.at(-1)[1].posterKey, null, 'a failed generated poster does not block publishing');
  calls = []; failUpload = 'chosen-cover';
  await assert.rejects(() => publishVideoReel(base), /network error/);
  assert.ok(!calls.some((c) => c[0] === 'create'), 'a failed selected cover must not be silently discarded');
  calls = []; failUpload = false;
  const controller = new AbortController(); controller.abort();
  await assert.rejects(() => publishVideoReel({ ...base, signal: controller.signal }), /cancelled/);
  assert.ok(!calls.some((c) => c[0] === 'upload' || c[0] === 'create'));
  picked.durationMs = 61000;
  await assert.rejects(() => publishVideoReel(base), /60 seconds/);
  calls = [];
  await publishVideoReel({ ...base, allowLongVideo: true, music: null });
  assert.ok(calls.some(([type, uri]) => type === 'upload' && uri === 'local-video'), 'the full video reaches upload');
  console.log('Reel video publication checks passed');
})().catch((error) => { console.error(error); process.exitCode = 1; });
