const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const start = editor.indexOf('  const stopVoice = useCallback(');
const end = editor.indexOf('  // The timer runs while recording', start);
assert.ok(start >= 0 && end > start, 'recording callbacks exist');
const callbacks = ts.transpileModule(`${editor.slice(start, end)}\nreturn { startVoice, stopVoice };`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const buildCallbacks = new Function('context', `with (context) { ${callbacks} }`);

function makeRecorder({ granted = true, uri = 'file:///replacement.m4a', stop = async () => {} } = {}) {
  const state = { uri: 'file:///previous.m4a', start: 2, sourceStart: 1, duration: 3, error: null, recording: false };
  let now = 10000;
  const context = {
    useCallback: (fn) => fn,
    Date: { now: () => now },
    voiceRecordingRef: { current: false }, voiceStartPending: { current: false }, voicePermissionGrace: { current: 0 }, voiceRequest: { current: 0 },
    voiceStartedAt: { current: 0 }, voiceRecordPosition: { current: 4 },
    mountedRef: { current: true }, appActiveRef: { current: true }, previewEpoch: { current: 0 }, voiceCap: 8,
    AudioModule: { getRecordingPermissionsAsync: async () => ({ granted }), requestRecordingPermissionsAsync: async () => ({ granted }) },
    stopVoicePlayback: async () => {}, setAudioModeAsync: async () => {},
    voiceRecorder: { uri, prepareToRecordAsync: async () => {}, record() {}, stop },
    setVoiceUri: (value) => { state.uri = value; }, setVoiceStart: (value) => { state.start = value; },
    setVoiceSourceStart: (value) => { state.sourceStart = value; }, setVoiceDurationSec: (value) => { state.duration = value; },
    setVoiceError: (value) => { state.error = value; }, setVoiceRecording: (value) => { state.recording = value; },
    setVoiceSeconds: () => {},
  };
  return { state, context, advance: (ms) => { now += ms; }, ...buildCallbacks(context) };
}

test('a replacement keeps the prior take until a new recording is saved', async () => {
  const recorder = makeRecorder();
  await recorder.startVoice();
  assert.deepEqual(recorder.state, { uri: 'file:///previous.m4a', start: 2, sourceStart: 1, duration: 3, error: null, recording: true });
  recorder.advance(1200);
  await recorder.stopVoice();
  assert.equal(recorder.state.uri, 'file:///replacement.m4a');
  assert.equal(recorder.state.start, 4);
  assert.equal(recorder.state.sourceStart, 0);
  assert.equal(recorder.state.duration, 1.2);
  assert.equal(recorder.state.recording, false);
});

test('failed and missing recordings leave the previous take and timing intact', async () => {
  for (const options of [{ stop: async () => { throw Error('disk'); } }, { uri: null }]) {
    const recorder = makeRecorder(options);
    await recorder.startVoice();
    await recorder.stopVoice();
    assert.deepEqual(recorder.state, { uri: 'file:///previous.m4a', start: 2, sourceStart: 1, duration: 3,
      error: 'Could not save the recording. Try again.', recording: false });
  }
});

test('denied permission leaves the earlier take intact', async () => {
  const recorder = makeRecorder({ granted: false });
  await recorder.startVoice();
  assert.equal(recorder.state.uri, 'file:///previous.m4a');
  assert.equal(recorder.state.duration, 3);
  assert.equal(recorder.state.error, 'Allow microphone access to record a voiceover.');
  assert.equal(recorder.state.recording, false);
});

test('a canceled in-flight stop cannot replace the earlier take', async () => {
  let finish;
  const recorder = makeRecorder({ stop: () => new Promise((resolve) => { finish = resolve; }) });
  await recorder.startVoice();
  const stopping = recorder.stopVoice();
  recorder.context.voiceRequest.current += 1;
  finish();
  await stopping;
  assert.equal(recorder.state.uri, 'file:///previous.m4a');
  assert.equal(recorder.state.duration, 3);
});

test('imported audio replaces the voiceover only after a valid file loads', async () => {
  const start = editor.indexOf('  const importVoiceFile = useCallback(');
  const end = editor.indexOf('  // Captions:', start);
  assert.ok(start >= 0 && end > start);
  const js = ts.transpileModule(`${editor.slice(start, end)}\nreturn importVoiceFile;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const loadImport = new Function('context', `with (context) { ${js} }`);
  const previous = { uri: 'file:///old.m4a', duration: 3, start: 1, error: null };
  let state, picked, duration, unloaded, hasAudio, pickerOptions;
  const ctx = {
    useCallback: fn => fn, voiceStartPending: { current: false }, voiceImportPending: { current: false },
    voiceRecordingRef: { current: false }, appActiveRef: { current: true }, mountedRef: { current: true },
    voiceRequest: { current: 0 }, voiceRecordPosition: { current: 4 }, voiceCap: 8,
    setVoiceImporting() {}, setVoiceError: value => { state.error = value; }, stopVoicePlayback: async () => {},
    DocumentPicker: { getDocumentAsync: async options => { pickerOptions = options; return picked; } },
    probeVideoAudio: async () => hasAudio,
    Audio: { Sound: { createAsync: async () => ({ status: { isLoaded: true, durationMillis: duration }, sound: { unloadAsync: async () => { unloaded++; } } }) } },
    setVoiceUri: value => { state.uri = value; }, setVoiceStart: value => { state.start = value; },
    setVoiceSourceStart() {}, setVoiceDurationSec: value => { state.duration = value; }, setVoiceSeconds() {},
  };
  const run = loadImport(ctx);
  state = { ...previous }; unloaded = 0; picked = { canceled: true, assets: null };
  await run();
  assert.deepEqual(state, previous);
  picked = { canceled: false, assets: [{ uri: 'file:///music.mp3' }] }; duration = 0;
  await run();
  assert.equal(state.uri, previous.uri);
  assert.match(state.error, /Could not import/);
  duration = 12000;
  await run();
  assert.deepEqual(state, { uri: 'file:///music.mp3', duration: 8, start: 4, error: null });
  assert.equal(unloaded, 2);
  assert.equal(ctx.voiceImportPending.current, false);
  state = { ...previous };
  picked = { canceled: false, assets: [{ uri: 'file:///clip.mp4' }] };
  hasAudio = false;
  await run('video');
  assert.equal(pickerOptions.type, 'video/*');
  assert.equal(state.uri, previous.uri);
  assert.match(state.error, /no audio/);
  hasAudio = null;
  await run('video');
  assert.equal(state.uri, previous.uri);
  assert.match(state.error, /Could not check/);
  hasAudio = true;
  await run('video');
  assert.deepEqual(state, { uri: 'file:///clip.mp4', duration: 8, start: 4, error: null });
  assert.equal(unloaded, 3);
  state = { ...previous };
  let finish;
  ctx.Audio.Sound.createAsync = () => new Promise(resolve => { finish = resolve; });
  const pending = run();
  while (!finish) await new Promise(resolve => setImmediate(resolve));
  ctx.voiceRequest.current++;
  finish({ status: { isLoaded: true, durationMillis: 2000 }, sound: { unloadAsync: async () => { unloaded++; } } });
  await pending;
  assert.deepEqual(state, previous);
  assert.equal(unloaded, 4);
});
