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
    voiceRecordingRef: { current: false }, voiceStartPending: { current: false }, voiceRequest: { current: 0 },
    voiceStartedAt: { current: 0 }, voiceRecordPosition: { current: 4 },
    mountedRef: { current: true }, appActiveRef: { current: true }, previewEpoch: { current: 0 }, voiceCap: 8,
    AudioModule: { requestRecordingPermissionsAsync: async () => ({ granted }) },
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
