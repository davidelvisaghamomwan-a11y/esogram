const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');

function bridge(supported) {
  const calls = [];
  const native = {
    ...(supported === null ? {} : { supportsVoiceFilter: () => supported }),
    supportsVoicePitch: () => true,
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
const segment = (effect) => ({ sourceUri: 'file:///sample.mp4', startMs: 0, endMs: 2000, ...(effect === undefined ? {} : { voiceFilter: effect }) });
const timeline = (segments) => ({ segments, speed: 1, overlays: [], width: 1080, height: 1920, maxFrameRate: 30, cameraVolume: 1 });

test('older or gated native builds reject filters but still accept ordinary exports', async () => {
  for (const supported of [null, false]) {
    const { mixer, calls } = bridge(supported);
    await mixer.exportTimeline(timeline([segment()]));
    await assert.rejects(mixer.exportTimeline(timeline([segment('robot')])), /not available/);
    await assert.rejects(mixer.exportVideo('file:///sample.mp4', { segments: [segment('echo')] }), /not available/);
    assert.equal(calls.length, 1);
  }
});

test('a compatible module receives the selected filters on both export routes', async () => {
  const { mixer, calls } = bridge(true);
  const options = timeline([segment(), segment('robot'), segment('megaphone'), segment('echo'), segment('vibrato')]);
  await mixer.exportTimeline(options);
  await mixer.exportVideo('file:///sample.mp4', { segments: [segment('echo')] });
  assert.deepEqual(calls[0], ['timeline', options]);
  assert.equal(calls[1][2].segments[0].voiceFilter, 'echo');
});

test('invalid filters, still images and conflicting pitch fail before native export', async () => {
  const { mixer, calls } = bridge(true);
  const invalid = [null, 1, '', 'robotic'].map(segment);
  invalid.push({ ...segment('echo'), still: true }, { ...segment('echo'), voicePitch: 1.5 });
  for (const clip of invalid) {
    await assert.rejects(mixer.exportTimeline(timeline([clip])), /Invalid voice effect filter/);
    await assert.rejects(mixer.exportVideo('file:///sample.mp4', { segments: [clip] }), /Invalid voice effect filter/);
  }
  assert.deepEqual(calls, []);
});

test('native preview stays gated on old, unsupported or non-Android builds', () => {
  const source = ts.transpileModule(fs.readFileSync('modules/esogram-audio-mixer/src/index.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  function load(platform, capability, viewFails = false) {
    let views = 0;
    const native = capability === undefined ? {} : { supportsVoiceFilterPreview: () => capability };
    const imports = { 'react-native': { Platform: { OS: platform } }, 'expo-modules-core': {
      requireOptionalNativeModule: () => native,
      requireNativeViewManager: () => { views++; if (viewFails) throw Error('missing view'); return 'VoicePreview'; },
    } };
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', source)((id) => imports[id] ?? require(id), mod, mod.exports);
    return { get: mod.exports.getVoiceFilterPreviewView, views: () => views };
  }
  for (const [platform, capability] of [['android', undefined], ['android', false], ['ios', true], ['web', true]]) {
    const preview = load(platform, capability);
    assert.equal(preview.get(), null);
    assert.equal(preview.views(), 0);
  }
  const missing = load('android', true, true);
  assert.equal(missing.get(), null);
  const supported = load('android', true);
  assert.equal(supported.get(), 'VoicePreview');
  assert.equal(supported.get(), 'VoicePreview');
  assert.equal(supported.views(), 1);
});
