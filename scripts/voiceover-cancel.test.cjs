const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
function callback(startMarker, endMarker, name, context) {
  const start = editor.indexOf(startMarker);
  const end = editor.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `${name} callback exists`);
  const body = ts.transpileModule(`${editor.slice(start, end)}\nreturn ${name};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function('context', `with (context) { ${body} }`)(context);
}

function makeEditor(keepOriginalSound) {
  const state = { uri: 'file:///old.m4a', seconds: 3, volume: 0.6, start: 2, sourceStart: 1,
    keepOriginalSound, open: false, error: 'old error' };
  const context = {
    useCallback: (fn) => fn, voiceFromTimeline: { current: false }, voiceRecordPosition: { current: 5 },
    voiceSnapshot: { current: null }, voiceRequest: { current: 0 }, voiceStartPending: { current: false },
    voiceUri: state.uri, voiceDurationSec: state.seconds, voiceVolume: state.volume,
    voiceStart: state.start, voiceSourceStart: state.sourceStart, keepOriginalSound,
    setPanel() {}, setSelection() {}, pauseVideo() {}, stopVoice: async () => {}, stopVoicePlayback: async () => {},
    setVoiceOpen: (value) => { state.open = value; }, setVoiceUri: (value) => { state.uri = value; },
    setVoiceStart: (value) => { state.start = value; }, setVoiceSourceStart: (value) => { state.sourceStart = value; },
    setVoiceDurationSec: (value) => { state.seconds = value; }, setVoiceVolume: (value) => { state.volume = value; },
    setKeepOriginalSound: (value) => { state.keepOriginalSound = value; }, setVoiceSeconds() {},
    setVoiceError: (value) => { state.error = value; },
  };
  return {
    state, context,
    open: callback('  const openVoiceover = useCallback(', '\n  const openCaptions', 'openVoiceover', context),
    cancel: callback('  const cancelVoice = useCallback(', '\n  // Hold to record', 'cancelVoice', context),
    done: callback('  const closeVoice = useCallback(', '\n  // Cancel drops', 'closeVoice', context),
  };
}

for (const initial of [true, false]) {
  test(`cancel restores the ${initial ? 'enabled' : 'disabled'} original-sound setting and voiceover`, async () => {
    const editor = makeEditor(initial);
    editor.open(true);
    Object.assign(editor.state, { uri: 'file:///new.m4a', seconds: 1, volume: 0.2, start: 0, sourceStart: 0, keepOriginalSound: !initial });
    await editor.cancel();
    assert.deepEqual(editor.state, { uri: 'file:///old.m4a', seconds: 3, volume: 0.6, start: 2, sourceStart: 1,
      keepOriginalSound: initial, open: false, error: null });
  });
}

test('Done keeps the updated setting and canvas entry resets the recording position', async () => {
  const editor = makeEditor(true);
  editor.open(false);
  assert.equal(editor.context.voiceRecordPosition.current, 0);
  editor.state.keepOriginalSound = false;
  await editor.done();
  assert.equal(editor.state.keepOriginalSound, false);
  assert.equal(editor.state.open, false);
});

for (const action of ['cancel', 'done']) {
  test(`${action} stops preview immediately while recorder cleanup is pending`, async () => {
    const editor = makeEditor(true);
    editor.open(true);
    let finish;
    let previewStops = 0;
    editor.context.stopVoice = () => new Promise((resolve) => { finish = resolve; });
    editor.context.stopVoicePlayback = async () => { previewStops++; };
    const closing = editor[action]();
    assert.equal(previewStops, 1);
    finish();
    await closing;
    assert.equal(editor.state.open, false);
  });
}
