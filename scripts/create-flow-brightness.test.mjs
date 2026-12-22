/**
 * Create-flow brightness tests.
 * Runs the real brightness module in Node with mocked native modules and
 * checks the moderate boost, the user slider, shade/system override, restore
 * and the picker wiring.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => fs.readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const settle = async () => { for (let i = 0; i < 4; i += 1) await flush(); };

function loadBrightness(os = 'android', options = {}) {
  const calls = [];
  let appStateHandler = null;
  let brightnessHandler = null;
  let system = options.system ?? 0.2;
  let windowLevel = null;
  const storage = new Map(Object.entries(options.storage ?? {}));
  const brightness = {
    async isAvailableAsync() { return true; },
    async getBrightnessAsync() { calls.push(['get', null]); return windowLevel ?? system; },
    async getSystemBrightnessAsync() { calls.push(['getSystem', null]); return system; },
    async setBrightnessAsync(value) { calls.push(['set', value]); windowLevel = value; },
    async restoreSystemBrightnessAsync() { calls.push(['restore', null]); windowLevel = null; },
    async setSystemBrightnessAsync(value) { calls.push(['setSystem', value]); system = value; },
    addBrightnessListener(handler) { calls.push(['listen', null]); brightnessHandler = handler; return { remove() { brightnessHandler = null; } }; },
  };
  const reactNative = {
    AppState: { addEventListener: (_event, handler) => { appStateHandler = handler; return { remove() {} }; } },
    Platform: { OS: os },
  };
  const asyncStorage = {
    async getItem(key) { calls.push(['storageGet', key]); return storage.has(key) ? storage.get(key) : null; },
    async setItem(key, value) { calls.push(['storageSet', key, value]); storage.set(key, String(value)); },
  };
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', transpile(read('lib/createFlowBrightness.ts')))(
    mod, mod.exports, (name) => {
      if (name === 'expo-brightness') return brightness;
      if (name === 'react') return { useEffect: () => {} };
      if (name === 'react-native') return reactNative;
      if (name === '@react-native-async-storage/async-storage') return { default: asyncStorage, ...asyncStorage };
      throw new Error('unexpected import ' + name);
    }
  );
  return {
    ...mod.exports,
    calls,
    storage,
    get effective() { return windowLevel ?? system; },
    setSystem(value) { system = value; },
    fireAppState: (state) => appStateHandler?.(state),
    fireBrightness: (value) => brightnessHandler?.({ brightness: value }),
  };
}

test('phone at 30% opens picker at 45% (plus 15%), not 70% or 100%', async () => {
  const b = loadBrightness('android', { system: 0.3 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  const sets = b.calls.filter(([kind]) => kind === 'set');
  assert.equal(sets.length, 1);
  assert.equal(sets[0][1], 0.45);
  assert.equal(b.calls.some(([kind]) => kind === 'setSystem'), false, 'system brightness is never written');
  release();
  await settle();
  assert.deepEqual(b.calls.at(-1), ['restore', null]);
  assert.equal(b.effective, 0.3);
});

test('phone at 40% caps the picker at 55%', async () => {
  const b = loadBrightness('android', { system: 0.4 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 0.55]);
  release();
  await settle();
  assert.equal(b.effective, 0.4);
});

test('phone already at 60% or more gets no boost and keeps the user brightness', async () => {
  const b = loadBrightness('android', { system: 0.6 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 0.6]);
  assert.equal(b.calls.some(([kind, value]) => kind === 'set' && value === 0.7), false);
  release();
  await settle();
  assert.equal(b.effective, 0.6);
});

test('phone at 90% keeps the user brightness', async () => {
  const b = loadBrightness('android', { system: 0.9 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 0.9]);
  assert.equal(b.calls.some(([kind, value]) => kind === 'set' && value === 1), false);
  release();
  await settle();
  assert.equal(b.effective, 0.9);
});

test('sun slider lowers preview, persists, and is kept on exit', async () => {
  const b = loadBrightness('android', { system: 0.2 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  b.setPickerBrightness(0.35);
  await settle();
  assert.equal(b.effective, 0.35);
  assert.equal(b.storage.get('esogram.pickerBrightness'), '0.35');
  release();
  await settle();
  assertEqualsLastSet(b, 0.35);
  assert.equal(b.effective, 0.35, 'user slider level stays after exit');
});

function assertEqualsLastSet(b, value) {
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', value]);
}

test('reopening picker remembers the reduced slider level', async () => {
  const storage = { 'esogram.pickerBrightness': '0.35' };
  const b = loadBrightness('android', { system: 0.2, storage });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 0.35]);
  release();
  await settle();
});

test('notification shade yields to user, reduced brightness stays, no snap back', async () => {
  const b = loadBrightness('android', { system: 0.3 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  assert.equal(b.effective, 0.45);

  // Pull notification shade: app override is dropped at once.
  b.fireAppState('blur');
  await settle();
  assert.equal(b.effective, 0.3);
  assert.equal(b.calls.filter(([kind]) => kind === 'restore').length, 1);

  // User drags phone brightness to 25%.
  b.setSystem(0.25);
  b.fireBrightness(0.25);
  await settle();
  assert.equal(b.effective, 0.25);
  assert.equal(b.storage.get('esogram.pickerBrightness'), '0.25');
  const setsAfter = b.calls.filter(([kind]) => kind === 'set').length;

  // Closing the shade does not snap back to 70%.
  b.fireAppState('active');
  await settle();
  assert.equal(b.effective, 0.25);
  assert.equal(b.calls.filter(([kind]) => kind === 'set').length, setsAfter);

  // Leaving the picker keeps the user's new level.
  release();
  await settle();
  assert.equal(b.effective, 0.25);
  assert.equal(b.calls.filter(([kind]) => kind === 'set').length, setsAfter);
});

test('system slider change without shade event also wins and remembers', async () => {
  const b = loadBrightness('android', { system: 0.2 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  b.setSystem(0.3);
  b.fireBrightness(0.3);
  await settle();
  assert.equal(b.effective, 0.3);
  assert.equal(b.storage.get('esogram.pickerBrightness'), '0.3');
  b.fireAppState('active');
  await settle();
  assert.equal(b.effective, 0.3);
  release();
  await settle();
  assert.equal(b.effective, 0.3);
});

test('picker to editor keeps one hold and restores original on final exit', async () => {
  const b = loadBrightness('android', { system: 0.3 });
  const releasePicker = b.acquireCreateFlowBrightness();
  await settle();
  const releaseEditor = b.acquireCreateFlowBrightness();
  await settle();
  releasePicker();
  await settle();
  assert.equal(b.calls.filter(([kind]) => kind === 'restore').length, 0);
  assert.equal(b.effective, 0.45);
  releaseEditor();
  await settle();
  assert.equal(b.calls.filter(([kind]) => kind === 'restore').length, 1);
  assert.equal(b.effective, 0.3);
});

test('editor preview uses the same +15% cap 55% boost and restores on exit', async () => {
  const b = loadBrightness('android', { system: 0.2 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 0.35]);
  release();
  await settle();
  assert.deepEqual(b.calls.at(-1), ['restore', null]);
  assert.equal(b.effective, 0.2);
});

test('iOS restores the exact original level after the picker closes', async () => {
  const b = loadBrightness('ios', { system: 0.2 });
  const release = b.acquireCreateFlowBrightness();
  await settle();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 0.35]);
  release();
  await settle();
  assert.deepEqual(b.calls.at(-1), ['set', 0.2]);
});

test('create flow screens all hold brightness and pickers show the sun slider', () => {
  const screens = [
    'src/components/MediaGalleryPicker.tsx',
    'components/media-picker/MediaPickerScreen.tsx',
    'src/screens/PostPicker.tsx',
    'src/screens/PostCrop.tsx',
    'src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx',
  ];
  for (const screen of screens) {
    assert.match(read(screen), /useCreateFlowBrightness\(\)/, `${screen} holds brightness`);
  }
  for (const picker of [
    'src/components/MediaGalleryPicker.tsx',
    'components/media-picker/MediaPickerScreen.tsx',
    'src/screens/PostPicker.tsx',
  ]) {
    assert.match(read(picker), /<PickerBrightnessSlider/, `${picker} has the sun slider`);
  }
  const slider = read('components/PickerBrightnessSlider.tsx');
  assert.match(slider, /accessibilityRole="adjustable"/);
  assert.match(slider, /accessibilityValue=/);
  assert.match(slider, /sunny-outline/);
  assert.match(slider, /PanResponder/);
});
