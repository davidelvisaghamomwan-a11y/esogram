const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const files = new Set();
const uploadKinds = [];
class TestFormData {
  fields = {};
  append(name, value) { this.fields[name] = value; }
}
class TestRequest {
  upload = {};
  open() {}
  setRequestHeader() {}
  send(form) {
    const kind = form.fields.kind;
    const key = `${kind}/owner/editor-media`;
    uploadKinds.push(kind);
    files.add(key);
    this.status = 201;
    this.responseText = JSON.stringify({ key, url: 'https://local.test/media' });
    this.onload();
  }
}
const uploadImports = {
  'react-native': { Platform: { OS: 'android' } },
  'expo-image-picker': {}, 'expo-video-thumbnails': {},
  './config': { API_BASE_URL: 'https://local.test', isApiConfigured: true },
  './session': { loadSession: async () => 'test-token' },
  './api': { getTwoFactorDeviceToken: () => null },
};
const uploadModule = { exports: {} };
const uploadSource = ts.transpileModule(fs.readFileSync('lib/uploads.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('require', 'module', 'exports', 'FormData', 'XMLHttpRequest', uploadSource)(
  (id) => { assert.ok(id in uploadImports, `unexpected import ${id}`); return uploadImports[id]; },
  uploadModule, uploadModule.exports, TestFormData, TestRequest,
);

class HttpError extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
let inserted = 0;
const env = {
  FILES: { head: async (key) => files.has(key) ? {} : null, get: async () => ({}) },
  DB: { prepare: () => ({ bind: () => ({ run: async () => { inserted++; } }) }) },
};
const worker = fs.readFileSync('worker/src/index.js', 'utf8');
const workerStart = worker.indexOf('async function createStory(request, env) {');
const workerEnd = worker.indexOf('\n/**\n * Permanently remove owned stories', workerStart);
assert.ok(workerStart >= 0 && workerEnd > workerStart);
const createStory = new Function(
  'requireUser', 'STORY_MEDIA_TYPES', 'STORY_AUDIENCES', 'HttpError', 'characterCount', 'STORY_TEXT_LIMIT',
  'mentionsIn', 'captionMentionTargets', 'now', 'inspectR2Media', 'one', 'saveAiModerationItem', 'mapStoryRow', 'json',
  `${worker.slice(workerStart, workerEnd)}\nreturn createStory;`,
)(
  async () => ({ id: 'owner', username: 'owner' }), new Set(['IMAGE', 'VIDEO', 'TEXT', 'BOOMERANG']),
  new Set(['EVERYONE', 'CLOSE_FRIENDS']), HttpError, (text) => text.length, 2200,
  () => [], async () => [], () => new Date().toISOString(), async () => ({ decision: 'approved' }),
  async () => null, async () => null, (_request, row) => row, (body, status) => ({ body, status }),
);

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const start = editor.indexOf('  const postStory = useCallback(');
const end = editor.indexOf('\n  const exportWithWatermark =', start);
assert.ok(start >= 0 && end > start);
const renderStart = editor.indexOf('  const renderMixedSlide = useCallback(');
const renderEnd = editor.indexOf('\n  const saveFilesToDevice =', renderStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart);
const publisherSource = ts.transpileModule(`${editor.slice(renderStart, renderEnd)}\n${editor.slice(start, end)}\nreturn postStory;`, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const musicModule = { exports: {} };
const curveGuard = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/media/curveAvailability.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(curveGuard, curveGuard.exports);
const voiceGuard = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/media/voiceEffectAvailability.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(voiceGuard, voiceGuard.exports);
const motionGuard = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/media/motionBlurAvailability.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(motionGuard, motionGuard.exports);
const reverseGuard = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/media/reverseAvailability.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText)(reverseGuard, reverseGuard.exports);
const musicSource = ts.transpileModule(fs.readFileSync('lib/media/photoMusic.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
new Function('module', 'exports', musicSource)(musicModule, musicModule.exports);
const durationModule = { exports: {} };
new Function('module', 'exports', ts.transpileModule(fs.readFileSync('lib/storyDuration.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(durationModule, durationModule.exports);
const STORY_PHOTO_DB_MUSIC_SECONDS = durationModule.exports.STORY_PHOTO_DB_MUSIC_SECONDS;

(async () => {
  // The real story handler rejects a successfully uploaded post key.
  files.add('post/owner/editor-media');
  await assert.rejects(() => createStory(new Request('https://local.test/api/stories', {
    method: 'POST', body: JSON.stringify({ media_type: 'IMAGE', media_key: 'post/owner/editor-media' }),
  }), env), { status: 400, code: 'invalid_media' });

  for (const { type, music, curve, voice, voiceFilter } of [
    { type: 'photo', music: null },
    { type: 'photo', music: { id: 'track', title: 'Song', artist: 'Artist', startTime: 4, trackDuration: 60 } },
    { type: 'video', music: null },
    { type: 'video', music: null, curve: true },
    { type: 'video', music: null, voice: true },
    { type: 'video', music: null, voiceFilter: 'echo' },
  ]) {
    const clip = { id: type, type, sourceDuration: type === 'video' ? 5 : 3, start: 0, end: type === 'video' ? 5 : 3,
      ...(curve ? { speedCurve: [{ source: 0, rate: 1 }, { source: 1, rate: 2 }] } : {}),
      ...(voice ? { voicePitch: 1.5 } : {}), ...(voiceFilter ? { voiceFilter } : {}) };
    const state = { clips: [clip], currentClip: 0, speed: 1, texts: [] };
    const calls = { errors: [], posted: 0, payload: null, cleanFiles: [], mixes: [] };
    const dependencies = {
      useCallback: (fn) => fn, setError: (error) => { if (error) calls.errors.push(error); },
      ...curveGuard.exports,
      ...voiceGuard.exports,
      supportsVoicePitch: () => false, supportsVoiceFilter: () => false, supportsMotionBlur: () => false, supportsSpeedCurve: () => false,
      ...motionGuard.exports,
      ...reverseGuard.exports, supportsClipReverse: () => false,
      setNotice: () => {}, setProgress: () => {}, setCapture: () => {}, setPhotoNode: () => {},
      postedStoryClips: { current: new Set() },
      picked: [clip], useEditorStore: { getState: () => state }, mentionsIn: () => [],
      storyClip: (item) => ({ ...item, start: 0, end: item.type === 'photo' ? 15 : item.sourceDuration }),
      autoCutPlan: null, editorDraft: null, draftPublishMetadata: (value) => value,
      voiceover: type === 'video' ? { uri: 'file:///voice.m4a', startMs: 0, sourceStartMs: 0, durationMs: 2500, volume: 0.7 } : null,
      keepOriginalSound: false,
      videoOverlays: [],
      previewSoundCues: type === 'video' ? [{ id: 'cue', soundId: 'pop', startMs: 1300, gain: 0.7 }] : [],
      AudioMixer: { mix: async (uri, voiceUri, options) => {
        calls.mixes.push(['voice', uri, voiceUri, options]);
        return { uri: 'file:///voiced.mp4', durationMs: options.videoDurationMs };
      } },
      mixTimelineSoundEffects: async (options) => {
        calls.mixes.push(['effects', options]);
        return { uri: 'file:///mixed.mp4', durationMs: options.durationMs };
      },
      clearCheckpoint: () => {}, mountedRef: { current: true }, appActiveRef: { current: true },
      abortRef: { current: null }, DEFAULT_QUALITY: 'original', PHOTO_EXPORT_WIDTH: 1080,
      photoSlideSpan: () => ({ start: 0, end: 5 }), photoFrameForClip: () => ({ ratio: 1 }),
      photoRatioForClip: () => 1, mixedSlideSpan: (clips, index) => ({ start: 0, end: clips[index].end }),
      clipOutputDuration: (clip) => clip.end - clip.start,
      effectiveClipSpeed: () => 1, localSlideLayers: (layers) => layers, soundCues: [],
      captureEditedPhoto: async () => 'file:///photo.jpg',
      exportEditedVideo: async () => ({ uri: 'file:///video.mp4', type: 'video', duration: 5 }),
      preparePostMedia: async (media) => ({ uri: media.uri, kind: media.type, fileName: 'editor-media', mimeType: media.type === 'image' ? 'image/jpeg' : 'video/mp4' }),
      validateMedia: () => null, optimizeMedia: async (media) => ({ media }),
      uploadMedia: uploadModule.exports.uploadMedia, uploadStoryMedia: uploadModule.exports.uploadStoryMedia,
      music, ...musicModule.exports, STORY_PHOTO_DB_MUSIC_SECONDS, musicMuted: false, musicVolume: 1, videoVolume: 1,
      createStory: async (body, signal) => {
        assert.ok(signal instanceof AbortSignal);
        assert.equal(signal.aborted, false);
        calls.payload = body;
        const response = await createStory(new Request('https://local.test/api/stories', { method: 'POST', body: JSON.stringify(body) }), env);
        assert.equal(response.status, 201);
        return response.body;
      },
      useProfileStore: { getState: () => ({ me: null }) }, onPosted: () => { calls.posted++; },
    };
    const publish = new Function(...Object.keys(dependencies), publisherSource)(...Object.values(dependencies));
    const fromShare = type === 'video';
    const uploadsBefore = uploadKinds.length;
    await publish('EVERYONE', fromShare ? (files) => { calls.cleanFiles = files; } : undefined);
    if (curve || voice || voiceFilter) {
      assert.match(calls.errors[0], curve ? /Speed Curve edits are not available/ : /Voice effects are not available/);
      assert.equal(uploadKinds.length, uploadsBefore, 'unsupported edits are never uploaded');
      assert.equal(calls.posted, 0);
      continue;
    }
    assert.deepEqual(calls.errors, [], `${type} story posts without an error`);
    assert.equal(calls.posted, fromShare ? 0 : 1, 'only the normal Story action exits the editor');
    assert.deepEqual(calls.cleanFiles, fromShare ? ['file:///mixed.mp4'] : []);
    assert.equal(uploadKinds.at(-1), 'story', `${type} upload uses the story namespace`);
    assert.equal(calls.payload.media_key, 'story/owner/editor-media');
    assert.equal(calls.payload.media_type, type === 'photo' ? 'IMAGE' : 'VIDEO');
    const catalogueMusic = Boolean(music && music.isOriginal !== true);
    const expectedDuration = type === 'video' ? 5 : catalogueMusic ? STORY_PHOTO_DB_MUSIC_SECONDS : 15;
    assert.equal(calls.payload.duration, expectedDuration);
    if (type === 'video') {
      assert.deepEqual(calls.mixes.map(([kind]) => kind), ['voice', 'effects']);
      assert.equal(calls.mixes[0][3].videoVolume, 0, 'muted original audio does not mute the voiceover');
      assert.equal(calls.mixes[1][1].uri, 'file:///voiced.mp4');
      assert.equal(calls.mixes[1][1].cameraGain, 1, 'effects retain the rendered voiceover gain');
      assert.equal(calls.payload.video_volume, 1, 'Story playback must preserve the embedded mix');
    }
    if (music) {
      assert.equal(calls.payload.music.trackId, music.id);
      assert.equal(calls.payload.music.startAt, 4);
      assert.equal(calls.payload.duration, expectedDuration);
      assert.equal(calls.payload.music.fromDatabase, catalogueMusic);
      assert.equal(calls.payload.music.duration, expectedDuration);
    }
  }
  assert.equal(inserted, 3);
  console.log('Story editor photo and video publication passed.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
