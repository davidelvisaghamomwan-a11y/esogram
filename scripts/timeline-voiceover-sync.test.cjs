const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

const source = ts.transpileModule(fs.readFileSync('src/screens/TikTokStyleEditor/useTimelineAudioPreview.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const flush = () => new Promise((resolve) => setImmediate(resolve));
const defer = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };

function fixture({ deferredLoad = false } = {}) {
  let cursor = 0, now = 0, nextId = 0;
  const slots = [], effects = [], timers = new Map(), loads = [], players = [], releases = [];
  const react = {
    useRef(value) { const index = cursor++; return slots[index] ??= { current: value }; },
    useEffect(fn, deps) {
      const index = cursor++, old = slots[index];
      if (old && deps.length === old.deps.length && deps.every((item, i) => Object.is(item, old.deps[i]))) return;
      effects.push(() => { old?.cleanup?.(); slots[index] = { deps, cleanup: fn() }; });
    },
  };
  const timersApi = {
    setTimeout(fn, delay) { const id = ++nextId; timers.set(id, { fn, at: now + delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  };
  const Audio = { Sound: { createAsync: async (uri, options) => {
    const player = { uri, options, statuses: [], unloads: 0, setOnPlaybackStatusUpdate(fn) { this.statusHandler = fn; },
      async setStatusAsync(status) { this.statuses.push(status); }, async unloadAsync() { this.unloads++; }, async pauseAsync() {} };
    players.push(player);
    if (deferredLoad) { const d = defer(); loads.push(d); await d.promise; }
    return { sound: player };
  } } };
  const imports = { 'expo-av': { Audio }, react,
    '@/lib/media/mixTimelineSoundEffects': { createSoundPreviewSource: () => ({ uri: 'file:///effects.wav', release: () => releases.push('effects') }) },
    '@/lib/media/timelineSoundEffects': { renderSoundEffects: (cues) => cues.length ? { bytes: new Uint8Array(1), durationMs: 10000 } : null },
  };
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', source)(
    (name) => { if (!(name in imports)) throw Error(name); return imports[name]; }, mod, mod.exports, timersApi.setTimeout, timersApi.clearTimeout,
  );
  const params = { enabled: true, cycle: 0, playhead: 2, durationMs: 15000, cues: [], voiceUri: 'file:///voice.m4a',
    voiceStartMs: 5000, voiceSourceStartMs: 1200, voiceDurationMs: 2000, voiceVolume: 0.6 };
  function render(patch = {}) { Object.assign(params, patch); cursor = 0; mod.exports.useTimelineAudioPreview(params); while (effects.length) effects.shift()(); }
  function advance(ms) {
    const target = now + ms;
    for (;;) {
      const first = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!first || first[1].at > target) break;
      timers.delete(first[0]); now = first[1].at; first[1].fn();
    }
    now = target;
  }
  return { render, advance, players, loads, releases };
}

test('voice waits for the video playhead instead of wall-clock time', async () => {
  const f = fixture(); f.render(); f.advance(0); await flush();
  assert.equal(f.players.length, 1);
  f.advance(4000);
  assert.deepEqual(f.players[0].statuses, [], 'a stalled video must not start voiceover');
  f.render({ playhead: 5.25 });
  assert.deepEqual(f.players[0].statuses, [{ positionMillis: 1450, shouldPlay: true }]);
  f.render({ playhead: 5.5 });
  assert.equal(f.players[0].statuses.length, 1);
});

test('skipping past the voice end never plays it', async () => {
  const f = fixture(); f.render(); f.advance(0); await flush();
  f.render({ playhead: 8 }); f.advance(10000);
  assert.deepEqual(f.players[0].statuses, []);
});

test('a voice that loads after pause is unloaded without playback', async () => {
  const f = fixture({ deferredLoad: true }); f.render({ playhead: 5.5 }); f.advance(0); await flush();
  f.render({ enabled: false }); f.loads[0].resolve(); await flush();
  assert.equal(f.players[0].unloads, 1);
  assert.deepEqual(f.players[0].statuses, []);
});

test('starting after the voice begins seeks into the trimmed recording', async () => {
  const f = fixture(); f.render({ playhead: 5.5 }); f.advance(0); await flush();
  assert.deepEqual(f.players[0].statuses, [{ positionMillis: 1700, shouldPlay: true }]);
});

test('looping unloads old audio and waits for the voice start again', async () => {
  const f = fixture(); f.render({ playhead: 5.5 }); f.advance(0); await flush();
  f.render({ cycle: 1, playhead: 0 }); f.advance(0); await flush();
  assert.equal(f.players[0].unloads, 1);
  f.advance(8000);
  assert.deepEqual(f.players[1].statuses, []);
  f.render({ playhead: 5 });
  assert.deepEqual(f.players[1].statuses, [{ positionMillis: 1200, shouldPlay: true }]);
});

test('sound effects continue from the timeline and release on pause', async () => {
  const f = fixture(); f.render({ cues: [{ id: 'cue' }] }); f.advance(0); await flush();
  assert.equal(f.players.length, 2);
  assert.deepEqual(f.players[0].statuses, []);
  assert.deepEqual(f.players[1].statuses, [{ positionMillis: 2000, shouldPlay: true }]);
  f.render({ enabled: false }); await flush();
  assert.equal(f.players[0].unloads, 1);
  assert.equal(f.players[1].unloads, 1);
  assert.deepEqual(f.releases, ['effects']);
  f.render({ playhead: 6 });
  assert.deepEqual(f.players[0].statuses, []);
});
