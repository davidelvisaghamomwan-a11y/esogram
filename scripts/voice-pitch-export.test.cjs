const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function bridge(supported) {
  const calls = [];
  const native = {
    ...(supported === null ? {} : { supportsVoicePitch: () => supported }),
    exportTimeline: async (options) => { calls.push(['timeline', options]); },
    exportVideo: async (uri, options) => { calls.push(['video', uri, options]); },
  };
  const source = ts.transpileModule(fs.readFileSync('modules/esogram-audio-mixer/src/index.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const module = { exports: {} };
  const imports = { 'react-native': { Platform: { OS: 'android' } }, 'expo-modules-core': { requireOptionalNativeModule: () => native } };
  new Function('require', 'module', 'exports', source)((id) => imports[id] ?? require(id), module, module.exports);
  return { mixer: module.exports.default, calls };
}
const segment = (pitch) => ({ sourceUri: 'file:///sample.mp4', startMs: 0, endMs: 2000, ...(pitch === undefined ? {} : { voicePitch: pitch }) });
const timeline = (segments) => ({ segments, speed: 1, overlays: [], width: 1080, height: 1920, maxFrameRate: 30, cameraVolume: 1 });

test('old and gated native builds reject voice pitch without affecting ordinary exports', async () => {
  for (const supported of [null, false]) {
    const { mixer, calls } = bridge(supported);
    await mixer.exportTimeline(timeline([segment()]));
    await assert.rejects(mixer.exportTimeline(timeline([segment(1.2)])), /not available/);
    await assert.rejects(mixer.exportVideo('file:///sample.mp4', { segments: [segment(1.2)] }), /not available/);
    assert.equal(calls.length, 1);
  }
});

test('a compatible native module receives valid pitch values on both export routes', async () => {
  const { mixer, calls } = bridge(true);
  const options = timeline([segment(0.5), segment(2)]);
  await mixer.exportTimeline(options);
  await mixer.exportVideo('file:///sample.mp4', { segments: [segment(1.2)] });
  assert.deepEqual(calls[0], ['timeline', options]);
  assert.equal(calls[1][2].segments[0].voicePitch, 1.2);
});

test('invalid voice pitches and still images fail before native export', async () => {
  const { mixer, calls } = bridge(true);
  for (const pitch of [null, NaN, Infinity, 0, 0.49, 2.01, '1']) {
    await assert.rejects(mixer.exportTimeline(timeline([segment(pitch)])), /Invalid voice effect pitch/);
    await assert.rejects(mixer.exportVideo('file:///sample.mp4', { segments: [segment(pitch)] }), /Invalid voice effect pitch/);
  }
  await assert.rejects(mixer.exportTimeline(timeline([{ ...segment(1.2), still: true }])), /Invalid voice effect pitch/);
  assert.deepEqual(calls, []);
});
