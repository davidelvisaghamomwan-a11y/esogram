const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const extract = (a, b) => {
  const start = editor.indexOf(a), end = editor.indexOf(b, start);
  assert.ok(start >= 0 && end > start);
  return editor.slice(start, end);
};
const code = ts.transpileModule(
  `${extract('  const stopVoicePlayback = useCallback(', '\n  const stopVoice =')}\n${extract('  const togglePlayVoice = useCallback(', '\n  const deleteVoice =')}\nreturn { stopVoicePlayback, togglePlayVoice };`,
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;
const makeCallbacks = new Function('context', `with (context) { ${code} }`);
const defer = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = () => new Promise((resolve) => setImmediate(resolve));
function sound({ rejectPlay = false, rejectStop = false } = {}) {
  return { plays: 0, stops: 0, unloads: 0, callback: null,
    async playAsync() { this.plays++; if (rejectPlay) throw Error('play failed'); },
    async stopAsync() { this.stops++; if (rejectStop) throw Error('stop failed'); },
    async unloadAsync() { this.unloads++; },
    setOnPlaybackStatusUpdate(fn) { this.callback = fn; },
  };
}
function fixture({ mode = async () => {} } = {}) {
  const creations = [];
  const state = { playing: false, error: null };
  const context = {
    useCallback: (fn) => fn, mountedRef: { current: true }, appActiveRef: { current: true }, previewEpoch: { current: 0 },
    voicePlayer: { current: null }, voicePlaybackRequest: { current: 0 }, voicePlaybackPending: { current: false },
    voicePlaying: false, voiceUri: 'file:///voice.m4a', voiceSourceStart: 2, voiceDurationSec: 3, voiceVolume: 0.7,
    setVoicePlaying(value) { state.playing = value; context.voicePlaying = value; },
    setVoiceError(value) { state.error = value; },
    Audio: { setAudioModeAsync: mode, Sound: { createAsync: (uri, options) => {
      const task = defer(); creations.push({ ...task, uri, options }); return task.promise;
    } } },
  };
  return { ...makeCallbacks(context), context, creations, state };
}

test('cancelling a pending preview never starts audio after the sheet closes', async () => {
  const f = fixture(); const starting = f.togglePlayVoice(); await flush();
  const s = sound(); await f.stopVoicePlayback(); f.creations[0].resolve({ sound: s }); await starting;
  assert.equal(f.creations[0].options.shouldPlay, false);
  assert.equal(s.plays, 0); assert.equal(s.unloads, 1); assert.equal(f.state.playing, false);
});

test('a second tap cancels a pending preview instead of starting two players', async () => {
  const f = fixture(); const first = f.togglePlayVoice(); await flush();
  const second = f.togglePlayVoice(); await flush();
  const sounds = f.creations.map(() => sound());
  f.creations.forEach((creation, index) => creation.resolve({ sound: sounds[index] }));
  await Promise.all([first, second]);
  assert.equal(f.creations.length, 1);
  assert.equal(sounds[0].plays, 0); assert.equal(sounds[0].unloads, 1);
});

test('cancellation while configuring audio does not create a player', async () => {
  const setup = defer(); const f = fixture({ mode: () => setup.promise });
  const first = f.togglePlayVoice(); await f.stopVoicePlayback(); setup.resolve(); await flush();
  f.creations.forEach((creation) => creation.resolve({ sound: sound() }));
  await first;
  assert.equal(f.creations.length, 0);
});

test('normal playback honors the trimmed source, stops at its end, and releases on stop failure', async () => {
  const f = fixture(); const starting = f.togglePlayVoice(); await flush();
  const s = sound({ rejectStop: true }); f.creations[0].resolve({ sound: s }); await starting;
  assert.equal(f.creations[0].options.positionMillis, 2000);
  assert.equal(f.creations[0].options.volume, 0.7);
  assert.equal(s.plays, 1); assert.equal(f.state.playing, true);
  s.callback({ isLoaded: true, positionMillis: 5000 }); await flush();
  assert.equal(s.stops, 1); assert.equal(s.unloads, 1); assert.equal(f.state.playing, false);
});

test('a stale playback callback cannot stop a newer preview', async () => {
  const f = fixture(); let run = f.togglePlayVoice(); await flush();
  const old = sound(); f.creations[0].resolve({ sound: old }); await run;
  const oldCallback = old.callback; await f.stopVoicePlayback();
  run = f.togglePlayVoice(); await flush();
  const current = sound(); f.creations[1].resolve({ sound: current }); await run;
  oldCallback({ isLoaded: true, didJustFinish: true }); await flush();
  assert.equal(f.context.voicePlayer.current, current);
  assert.equal(current.stops, 0); assert.equal(f.state.playing, true);
});

test('a player that cannot start is released and reports an error', async () => {
  const f = fixture(); const run = f.togglePlayVoice(); await flush();
  const s = sound({ rejectPlay: true }); f.creations[0].resolve({ sound: s }); await run;
  assert.equal(s.unloads, 1);
  assert.equal(f.state.playing, false);
  assert.equal(f.state.error, 'Could not play the recording.');
});

test('cancelling while play is starting releases the sound and never restores playing state', async () => {
  const f = fixture(); const run = f.togglePlayVoice(); await flush();
  const started = defer(); const s = sound();
  s.playAsync = () => started.promise;
  f.creations[0].resolve({ sound: s }); await flush();
  await f.stopVoicePlayback(); started.resolve(); await run;
  assert.equal(s.stops, 1); assert.equal(s.unloads, 1);
  assert.equal(f.context.voicePlayer.current, null);
  assert.equal(f.state.playing, false);
});

test('an immediately completed preview is not started again', async () => {
  const f = fixture(); const run = f.togglePlayVoice(); await flush();
  const s = sound();
  s.setOnPlaybackStatusUpdate = (callback) => callback({ isLoaded: true, didJustFinish: true });
  f.creations[0].resolve({ sound: s }); await run; await flush();
  assert.equal(s.plays, 0); assert.equal(s.unloads, 1);
  assert.equal(f.state.playing, false);
});

test('a tap before the playing state refresh still stops the active sound', async () => {
  const f = fixture(); const first = f.togglePlayVoice(); await flush();
  const old = sound(); f.creations[0].resolve({ sound: old }); await first;
  f.context.voicePlaying = false; // Simulate an event using the previous render.
  const second = f.togglePlayVoice(); await flush();
  for (const creation of f.creations.slice(1)) creation.resolve({ sound: sound() });
  await second;
  assert.equal(f.creations.length, 1);
  assert.equal(old.stops, 1); assert.equal(old.unloads, 1);
  assert.equal(f.state.playing, false);
});

for (const flag of ['mountedRef', 'appActiveRef']) {
  test(`a pending load cannot start after ${flag} becomes false`, async () => {
    const f = fixture(); const run = f.togglePlayVoice(); await flush();
    f.context[flag].current = false;
    const s = sound(); f.creations[0].resolve({ sound: s }); await run;
    assert.equal(s.plays, 0); assert.equal(s.unloads, 1);
    assert.equal(f.state.playing, false);
  });
}
