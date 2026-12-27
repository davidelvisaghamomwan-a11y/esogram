const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { test } = require('node:test');

const read = (file) => fs.readFileSync(file, 'utf8');
const loadTs = (file) => {
  const exports = {};
  const code = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
  }).outputText;
  new Function('require', 'exports', code)((id) => {
    throw new Error(`Unexpected import ${id} from ${file}`);
  }, exports);
  return exports;
};

const { pickerCameraCaptureEdits } = loadTs('lib/pickerCameraCapture.ts');

const calls = [];
let postingAllowed = true;
const guard = (file, name) => {
  const exports = {};
  new Function('module', 'exports', ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText)({ exports }, exports);
  assert.equal(typeof exports[name], 'function');
  return exports;
};
const curveGuard = guard('lib/media/curveAvailability.ts', 'assertNoUnsupportedSpeedCurves');
const voiceGuard = guard('lib/media/voiceEffectAvailability.ts', 'assertNoUnsupportedVoiceEffects');
const motionGuard = guard('lib/media/motionBlurAvailability.ts', 'assertNoUnsupportedMotionBlur');
const navModule = { exports: {} };
new Function('require', 'module', 'exports', ts.transpileModule(read('src/navigation/createFlow.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
}).outputText)((id) => {
  if (id === 'expo-router') return { router: {
    push: (route) => calls.push(['push', route]),
    replace: (route) => calls.push(['replace', route]),
  } };
  if (id === '@esogram/audio-mixer') return {
    supportsMotionBlur: () => false, supportsSpeedCurve: () => false,
    supportsVoicePitch: () => false, supportsVoiceFilter: () => false,
  };
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => postingAllowed };
  if (id === '@/lib/media/curveAvailability') return curveGuard;
  if (id === '@/lib/media/voiceEffectAvailability') return voiceGuard;
  if (id === '@/lib/media/motionBlurAvailability') return motionGuard;
  throw new Error(`Unexpected import ${id}`);
}, navModule, navModule.exports);
const nav = navModule.exports;

const onlineFilter = {
  filter: {
    id: 'open-lut-1',
    name: 'Open LUT',
    licence: { name: 'CC0', attribution: 'Esogram Open LUTs' },
  },
  lutText: 'LUT_3D_SIZE 2\n0 0 0 1 0 0 0 1 0 1 1 0 0 0 1 1 0 1 0 1 1 1 1 1',
};

test('picker camera photo capture passes filter, intensity, online filter and effect to the editor handoff', () => {
  const camera = read('components/media-picker/PickerCamera.tsx');
  assert.match(camera, /pickerCameraCaptureEdits\(/);

  nav.clearEditorHandoff();
  calls.length = 0;
  const capture = {
    id: 'camera-1',
    uri: 'file:///photo.jpg',
    type: 'image',
    width: 1080,
    height: 1920,
    duration: 0,
    ...pickerCameraCaptureEdits({
      filter: 'Pure',
      filterIntensity: 64,
      onlineFilter,
      effectId: 'sparkle',
    }),
  };

  assert.equal(nav.openPickerCaptureEditor(capture, { storyMode: true, replace: true }), true);
  assert.deepEqual(calls.pop(), ['replace', '/create-flow/editor']);
  const handoff = nav.peekEditorHandoff();
  assert.equal(handoff.storyMode, true);
  const asset = handoff.assets[0];
  assert.equal(asset.type, 'photo');
  assert.equal(asset.initialFilter, 'Pure');
  assert.equal(asset.initialFilterIntensity, 64);
  assert.deepEqual(asset.initialOnlineFilter, {
    id: 'open-lut-1',
    name: 'Open LUT',
    lutText: onlineFilter.lutText,
    licence: 'CC0',
    attribution: 'Esogram Open LUTs',
  });
  assert.equal(asset.initialEffectId, 'sparkle');
  assert.equal(asset.initialEffectStrength, 100);
});

test('picker camera capture keeps online filter and effect when no built-in filter is selected', () => {
  const edits = pickerCameraCaptureEdits({
    filter: 'Normal',
    filterIntensity: 80,
    onlineFilter,
    effectId: 'sparkle',
  });
  assert.equal(edits.initialFilter, undefined);
  assert.equal(edits.initialFilterIntensity, 80);
  assert.equal(edits.initialOnlineFilter.id, 'open-lut-1');
  assert.equal(edits.initialEffectId, 'sparkle');
  assert.equal(edits.initialEffectStrength, 100);
  assert.deepEqual(pickerCameraCaptureEdits({ filter: 'Normal', filterIntensity: 100, effectId: 'normal' }), {
    initialFilter: undefined,
    initialFilterIntensity: undefined,
    initialOnlineFilter: undefined,
    initialEffectId: undefined,
    initialEffectStrength: undefined,
  });
});
