/**
 * Create-flow brightness tests.
 * Runs the real brightness module in Node with mocked native modules and checks
 * the picker/crop/editor/caption wiring and the picker look.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => fs.readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;

function loadBrightness(os, initialBrightness = 0.2) {
  const calls = [];
  let appStateHandler = null;
  const brightness = {
    async isAvailableAsync() { return true; },
    async getBrightnessAsync() { calls.push(['get', null]); return initialBrightness; },
    async setBrightnessAsync(value) { calls.push(['set', value]); },
    async restoreSystemBrightnessAsync() { calls.push(['restore', null]); },
  };
  const reactNative = {
    AppState: { addEventListener: (_event, handler) => { appStateHandler = handler; return { remove() {} }; } },
    Platform: { OS: os },
  };
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', transpile(read('lib/createFlowBrightness.ts')))(
    mod, mod.exports, (name) => {
      if (name === 'expo-brightness') return brightness;
      if (name === 'react') return { useEffect: () => {} };
      if (name === 'react-native') return reactNative;
      throw new Error('unexpected import ' + name);
    }
  );
  return { ...mod.exports, calls, fireAppState: (state) => appStateHandler?.(state) };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

test('Android: max brightness while any create screen is open, restore on last release', async () => {
  const b = loadBrightness('android');
  const releasePicker = b.acquireCreateFlowBrightness();
  await flush();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 1]);
  const releaseEditor = b.acquireCreateFlowBrightness();
  await flush();
  // Picker to editor: bright stays.
  releasePicker();
  await flush();
  assert.equal(b.calls.some(([kind]) => kind === 'restore'), false, 'closing one screen keeps brightness');
  releaseEditor();
  await flush();
  assert.equal(b.calls.filter(([kind]) => kind === 'restore').length, 1);
  // System setting is never written.
  assert.equal(b.calls.some(([kind, value]) => kind === 'set' && value !== 1), false);
  // Repeated release is harmless.
  releaseEditor();
  await flush();
  assert.equal(b.calls.filter(([kind]) => kind === 'restore').length, 1);
});

test('Minimise during editing, return: brightness is applied again', async () => {
  const b = loadBrightness('android');
  const release = b.acquireCreateFlowBrightness();
  await flush();
  const before = b.calls.filter(([kind]) => kind === 'set').length;
  b.fireAppState('background');
  b.fireAppState('active');
  await flush();
  assert.equal(b.calls.filter(([kind]) => kind === 'set').length, before + 1);
  assert.equal(b.calls.at(-1)[1], 1);
  release();
  await flush();
  assert.equal(b.calls.at(-1)[0], 'restore');
  // No boost after the flow ended.
  const after = b.calls.length;
  b.fireAppState('active');
  await flush();
  assert.equal(b.calls.length, after);
});

test('iOS: original brightness is restored exactly', async () => {
  const b = loadBrightness('ios', 0.2);
  const release = b.acquireCreateFlowBrightness();
  await flush();
  assert.deepEqual(b.calls.filter(([kind]) => kind === 'set').at(-1), ['set', 1]);
  release();
  await flush();
  assert.deepEqual(b.calls.at(-1), ['set', 0.2]);
});

test('create flow screens all hold the brightness boost', () => {
  const screens = [
    'src/components/MediaGalleryPicker.tsx',
    'components/media-picker/MediaPickerScreen.tsx',
    'src/screens/PostPicker.tsx',
    'src/screens/PostCrop.tsx',
    'src/screens/PostFilter.tsx',
    'src/screens/PostCaption.tsx',
    'src/screens/CameraScreen.tsx',
    'src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx',
  ];
  for (const path of screens) {
    const source = read(path);
    assert.match(source, /useCreateFlowBrightness\(\);/, `${path} boosts brightness`);
  }
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.dependencies['expo-brightness'], 'expo-brightness is a dependency');
});

test('picker look: white background, black tabs, light grey placeholder, no dim on thumbnails', () => {
  const picker = read('src/components/MediaGalleryPicker.tsx');
  assert.match(picker, /const WHITE = '#FFFFFF';/);
  assert.match(picker, /const BLACK = '#111111';/);
  assert.match(picker, /const MUTED = '#8E8E93';/);
  assert.match(picker, /const PILL = '#F1F1F2';/);
  assert.match(picker, /const PLACEHOLDER = '#EFEFF0';/);
  assert.match(picker, /root: \{\s*flex: 1,\s*backgroundColor: WHITE,/);
  assert.match(picker, /tabTextActive: \{\s*color: BLACK,/);
  assert.match(picker, /tabLineActive: \{\s*backgroundColor: BLACK,/);
  assert.match(picker, /tile: \{\s*overflow: 'hidden',\s*backgroundColor: PLACEHOLDER,/);
  assert.match(picker, /duration: \{\s*position: 'absolute',\s*right: 6,\s*bottom: 5,\s*color: WHITE,/);
  assert.match(picker, /multiText: \{\s*color: BLACK,/);
  // The thumbnail itself has no opacity, tint or dark overlay.
  const thumb = picker.slice(picker.indexOf('function Thumb('), picker.indexOf('function GridRowGap'));
  assert.ok(!/opacity|tintColor|rgba\(0,\s*0,\s*0|backgroundColor: BLACK/i.test(thumb), 'thumbnails stay full brightness');
  // Selection badge does not cover or dim the photo.
  const tile = picker.slice(picker.indexOf('renderItem={({ item }) => {'), picker.indexOf('ListEmptyComponent'));
  assert.ok(!/opacity/.test(tile.replace(/rgba\(0, 0, 0, 0\.18\)/g, '')), 'no dim on selected or unselected tiles');
});

test('crop, filter and editor previews keep the photo at full brightness', () => {
  const crop = read('src/screens/PostCrop.tsx');
  assert.match(crop, /accessibilityLabel="Photo to crop"/);
  const cropImage = crop.slice(crop.indexOf('accessibilityLabel="Photo to crop"') - 500, crop.indexOf('accessibilityLabel="Photo to crop"'));
  assert.ok(!/opacity/.test(cropImage), 'crop photo has no dim overlay');
  const filter = read('src/screens/PostFilter.tsx');
  assert.match(filter, /accessibilityLabel="Filtered photo preview"/);
  assert.match(filter, /style=\{\[styles.filterCircle, lookFilterStyle/);
  const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
  assert.match(editor, /useCreateFlowBrightness\(\);/);
  assert.ok(!/backgroundColor: '#1A1A1A'[\s\S]{0,80}photoStage/.test(editor));
});
