const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const code = ts.transpileModule(fs.readFileSync('src/screens/cameraRecording.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const helpers = { exports: {} };
let measured = 7.25;
new Function('require', 'module', 'exports', code)((id) => id === 'react-native-compressor'
  ? { getVideoMetaData: async () => { if (measured === null) throw new Error('unavailable'); return { duration: measured }; } }
  : require(id), helpers, helpers.exports);
const { cameraZoom, remainingCameraSeconds, recordedVideoDuration } = helpers.exports;
assert.equal(cameraZoom(0.2, 150, 300), 0.7);
assert.equal(cameraZoom(0.2, 900, 300), 1);
assert.equal(cameraZoom(0.2, -900, 300), 0);
assert.equal(remainingCameraSeconds([{ duration: 10 }, { duration: 15 }], 60), 35);
assert.equal(remainingCameraSeconds([{ duration: 65 }], 60), 0);
assert.equal(remainingCameraSeconds([{ duration: 10, trim: { start: 0, end: 5 } }], 60), 55);

const file = ts.createSourceFile('CameraScreen.tsx', fs.readFileSync('src/screens/CameraScreen.tsx', 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let callback;
function visit(node) {
  if (ts.isVariableDeclaration(node) && node.name.getText(file) === 'startRecording') callback = node.initializer.getText(file);
  ts.forEachChild(node, visit);
}
visit(file);
assert.ok(callback);
const compiled = ts.transpileModule(`module.exports = ${callback}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;

(async () => {
  assert.equal(await recordedVideoDuration('file:///clip.mp4', 8), 7.25);
  measured = null;
  assert.equal(await recordedVideoDuration('file:///clip.mp4', 8), 8);
  let now = 1000, opened = [], staged = [], hint = '';
  const deps = {
    Platform: { OS: 'android' },
    filterIntensity: 100,
    cameraRef: { current: { recordAsync: async ({ maxDuration }) => {
      assert.equal(maxDuration, Math.floor(60 - staged.reduce((sum, clip) => sum + clip.duration, 0)));
      now += 2500;
      return { uri: `file:///clip-${staged.length}.mp4` };
    }, stopRecording: () => {} } },
    recordingRef: { current: false }, busyRef: { current: false }, micPermission: { granted: true },
    mode: 60, recordLimit: 60, clipsRef: { current: [] }, remainingCameraSeconds,
    recordedVideoDuration: async (_uri, fallback) => fallback,
    MIN_RECORD_SECONDS: 1, setHint: (value) => { hint = value; }, captureGeneration: { current: 0 },
    setRecording: () => {}, setRecordSeconds: () => {}, startedAt: { current: 0 },
    recordTimer: { current: null }, setInterval: () => 1, clearInterval: () => {},
    Date: { now: () => now }, mountedRef: { current: true }, setGalleryUri: () => {},
    Alert: { alert: () => { throw new Error('Unexpected short recording'); } },
    captureFilter: undefined, initialOnlineFilter: { id: 'test-online', name: 'Test', lutText: '', licence: 'CC0', attribution: 'Test' },
    videoBackground: null, activeEffect: { id: 'sparkle' }, effectStrength: 38, speed: 2, retouch: true,
    setRecordedClips: (clips) => { staged = clips; }, openEditorWithAsset: (...args) => opened.push(args),
    switchCaptureMode: () => {},
  };
  const mod = { exports: null };
  new Function('module', ...Object.keys(deps), compiled)(mod, ...Object.values(deps));
  await mod.exports();
  const second = { exports: null };
  const nextClip = { ...deps, speed: 0.3 };
  new Function('module', ...Object.keys(nextClip), compiled)(second, ...Object.values(nextClip));
  await second.exports();
  assert.equal(staged.length, 2);
  assert.deepEqual(staged.map((clip) => clip.duration), [2.5, 2.5]);
  assert.deepEqual(staged.map((clip) => clip.initialSpeed), [2, 0.3]);
  assert.deepEqual(staged.map((clip) => [clip.initialEffectId, clip.initialEffectStrength]), [['sparkle', 38], ['sparkle', 38]]);
  assert.deepEqual(staged.map((clip) => clip.initialRetouch), [true, true], 'camera Retouch stays on the recorded clip');
  assert.deepEqual(staged.map((clip) => clip.initialOnlineFilter?.id), ['test-online', 'test-online'], 'camera online filter travels into the editor');
  assert.equal(opened.length, 0, 'recorded clips remain on camera until Next');
  deps.clipsRef.current = [{ duration: 59.5 }];
  await mod.exports();
  assert.match(hint, /limit reached/i);
  assert.equal(staged.length, 2);
  deps.mode = 'photo';
  deps.clipsRef.current = [];
  deps.cameraRef.current.recordAsync = async () => { now += 2500; return { uri: 'file:///hold.mp4' }; };
  const photoMod = { exports: null };
  new Function('module', ...Object.keys(deps), compiled)(photoMod, ...Object.values(deps));
  await photoMod.exports();
  assert.equal(opened.length, 1, 'holding the photo shutter still opens the editor');
  assert.equal(opened[0][0].initialEffectStrength, 38, 'camera strength follows a hold recording');
  assert.equal(opened[0][0].initialSpeed, undefined, 'photo-mode video speed is not applied twice');
  assert.equal(opened[0][1], 2);
  console.log('Camera records sequential clips and clamps zoom and total duration');
})().catch((error) => { console.error(error); process.exitCode = 1; });
