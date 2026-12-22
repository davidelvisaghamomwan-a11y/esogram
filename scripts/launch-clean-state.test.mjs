import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const read = (path) => readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;

function loadCleanup(storage, runtime = {}) {
  const mod = { exports: {} };
  const source = transpile(read('lib/launchCleanup.ts'));
  const asyncStorage = {
    getItem: async (key) => storage.get(key) ?? null,
    setItem: async (key, value) => { storage.set(key, value); },
    removeItem: async (key) => { storage.delete(key); },
    getAllKeys: async () => [...storage.keys()],
  };
  const constants = {
    expoConfig: { version: runtime.version ?? '1.0.0', android: { versionCode: runtime.versionCode ?? 1000000 } },
    nativeBuildVersion: runtime.build,
  };
  new Function('require', 'module', 'exports', source)((name) => {
    if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: asyncStorage };
    if (name === 'expo-constants') return { __esModule: true, default: constants };
    throw new Error(`Unexpected import ${name}`);
  }, mod, mod.exports);
  return mod.exports;
}

const readJson = (storage, key) => JSON.parse(storage.get(key));

test('every cold start drops legacy route and picker snapshots but keeps auth and preferences', async () => {
  const storage = new Map([
    ['esogram.resume.state.v1', JSON.stringify({ route: { path: '/create-flow/editor' }, crop: { uri: 'file:///a.jpg' }, feed: { offset: 900 } })],
    ['esogram.media-picker.v1', JSON.stringify({ tab: 'camera', selected: [{ id: 'a' }] })],
    ['instaclone.create.drafts.v1', JSON.stringify([{ id: 'draft-1' }])],
    ['esogram.shared-editor-draft.v1.user', JSON.stringify({ clips: [{ uri: 'file:///a.mp4' }] })],
    ['esogram.session', 'session-token'],
    ['instagram.session', 'web-session-token'],
    ['esogram.language', 'it'],
    ['esogram.ui-strings.it', '{ "a": "b" }'],
    ['esogram.themeMode', 'dark'],
    ['esogram.settings.v2:uid', '{"theme":"dark"}'],
    ['esogram.launch.build.v1', '1.0.0 (1000000)'],
  ]);
  const cleanup = loadCleanup(storage, { version: '1.0.0', versionCode: 1000000 });
  const result = await cleanup.cleanupTransientStateForLaunch();
  assert.equal(result.versionChanged, false);
  assert.equal(storage.has('esogram.resume.state.v1'), false);
  assert.equal(storage.has('esogram.media-picker.v1'), false);
  // Same build: explicit drafts, auth and prefs stay.
  assert.ok(storage.has('instaclone.create.drafts.v1'));
  assert.ok(storage.has('esogram.shared-editor-draft.v1.user'));
  assert.equal(storage.get('esogram.session'), 'session-token');
  assert.equal(storage.get('instagram.session'), 'web-session-token');
  assert.equal(storage.get('esogram.language'), 'it');
  assert.equal(storage.get('esogram.ui-strings.it'), '{ "a": "b" }');
  assert.equal(storage.get('esogram.themeMode'), 'dark');
  assert.ok(storage.has('esogram.settings.v2:uid'));
});

test('an app version or build change clears transient drafts/sheets but preserves session and language', async () => {
  const storage = new Map([
    ['esogram.launch.build.v1', '1.0.0 (1000000)'],
    ['esogram.resume.state.v1', JSON.stringify({ route: { path: '/direct/t/1' } })],
    ['esogram.media-picker.v1', JSON.stringify({ tab: 'camera' })],
    ['instaclone.create.drafts.v1', JSON.stringify([{ id: 'draft-1' }])],
    ['esogram.editor.drafts.v1', JSON.stringify([{ id: 'draft-2' }])],
    ['esogram.dm.drafts.v1', JSON.stringify({ 'thread-1': 'unsent' })],
    ['esogram.shared-editor-draft.v1.owner', JSON.stringify({ clips: [{ uri: 'file:///a.mp4' }] })],
    ['instaclone.stories.v1', JSON.stringify({ seen: { s1: true }, reminders: ['s2'], drafts: [{ id: 'story-draft' }] })],
    ['esogram.session', 'session-token'],
    ['esogram.language', 'fr'],
    ['esogram.ui-strings.fr', '{ "login": "Connexion" }'],
    ['esogram.themeMode', 'light'],
    ['esogram.settings.v2:uid', '{"theme":"light"}'],
  ]);
  const cleanup = loadCleanup(storage, { version: '1.0.1', versionCode: 1000001 });
  const result = await cleanup.cleanupTransientStateForLaunch();
  assert.equal(result.versionChanged, true);
  for (const key of [
    'esogram.resume.state.v1', 'esogram.media-picker.v1', 'instaclone.create.drafts.v1',
    'esogram.editor.drafts.v1', 'esogram.dm.drafts.v1', 'esogram.shared-editor-draft.v1.owner',
  ]) assert.equal(storage.has(key), false, `${key} cleared on update`);
  const stories = readJson(storage, 'instaclone.stories.v1');
  assert.deepEqual(stories.drafts, [], 'story drafts cleared on update');
  assert.deepEqual(stories.seen, { s1: true }, 'story preferences survive');
  assert.deepEqual(stories.reminders, ['s2']);
  assert.equal(storage.get('esogram.session'), 'session-token');
  assert.equal(storage.get('esogram.language'), 'fr');
  assert.equal(storage.get('esogram.ui-strings.fr'), '{ "login": "Connexion" }');
  assert.equal(storage.get('esogram.themeMode'), 'light');
  assert.ok(storage.has('esogram.settings.v2:uid'));
  assert.equal(storage.get('esogram.launch.build.v1'), '1.0.1 (1000001)');
});

test('cleanup is a one-time launch pass and keeps new drafts on later launches of the same build', async () => {
  const storage = new Map([['esogram.launch.build.v1', '0.9.0 (999)']]);
  const cleanup = loadCleanup(storage, { version: '1.0.0', versionCode: 1000000 });
  await cleanup.ensureLaunchCleanup();
  storage.set('instaclone.create.drafts.v1', JSON.stringify([{ id: 'new-draft' }]));
  cleanup.resetLaunchCleanupForTests();
  const second = loadCleanup(storage, { version: '1.0.0', versionCode: 1000000 });
  await second.ensureLaunchCleanup();
  assert.ok(storage.has('instaclone.create.drafts.v1'), 'same-build draft survives the next cold start');
});

test('navigation restore code is gone and the launch entry starts clean', () => {
  const layout = read('app/_layout.tsx');
  assert.ok(!layout.includes('hydrateResumeState'), 'startup does not load old resume state');
  assert.ok(!layout.includes('router.replace(saved'), 'startup does not reopen a saved route');
  assert.ok(!layout.includes('noteExplicitNavigation'), 'no route-restore hint');
  assert.ok(!layout.includes("saveResumeSection('route'"), 'the current route is not persisted');
  assert.ok(!layout.includes('resumeRoute'), 'route restore helper removed');
  assert.match(layout, /ensureLaunchCleanup\(\)/, 'launch cleanup runs at startup');

  const home = read('app/(tabs)/home.jsx');
  assert.ok(!home.includes("saveResumeSection('feed'"), 'feed offset is not persisted');
  assert.ok(!home.includes('hydrateResumeState'), 'feed does not restore scroll on launch');

  const pickerStore = read('store/mediaPickerStore.ts');
  assert.ok(!pickerStore.includes('AsyncStorage'), 'picker is memory-only');
  assert.ok(!pickerStore.includes('hydrateMediaPicker'), 'picker starts clean');
  assert.match(pickerStore, /tab: 'gallery'/);
  assert.match(pickerStore, /selected: \[\]/);

  const picker = read('components/media-picker/MediaPickerScreen.tsx');
  assert.ok(!picker.includes('hydrateResumeState'), 'picker does not reopen the crop sheet');
  const cropSheet = read('components/CropEditor.tsx');
  assert.ok(!cropSheet.includes('resumeState'), 'crop sheet is memory-only');
  const postFlow = read('src/navigation/PostFlow.tsx');
  assert.ok(!postFlow.includes('resumeState'), 'post draft is memory-only');
  const cropRoute = read('app/create-flow/crop.tsx');
  assert.ok(!cropRoute.includes('resumeState') && !cropRoute.includes('hydratePostDraft'), 'crop route never reloads an old draft');
  const postCrop = read('src/screens/PostCrop.tsx');
  assert.ok(!postCrop.includes('resumeState'), 'post crop never restores pan/zoom from disk');
  const editorRoute = read('app/create-flow/editor.tsx');
  assert.ok(!editorRoute.includes('loadSharedEditorDraft'), 'editor route does not auto-open a saved draft');
  assert.match(read('app/create/drafts.tsx'), /loadSharedEditorDraft/, 'drafts stay reachable from explicit navigation');
  assert.match(read('app/story/drafts.tsx'), /useStoryStore/, 'story drafts stay reachable from explicit navigation');
});

test('native launch config does not restore Activity, Fragment or ViewController state', () => {
  const plugin = read('plugins/withSavedThemeLaunch.js');
  assert.match(plugin, /super\.onCreate\(null\)/, 'Android MainActivity ignores savedInstanceState');
  assert.match(plugin, /@esogram-no-state-restore/, 'no-restore marker is documented');
  assert.ok(!plugin.includes('restoreState'), 'no Android state restoration is wired');
  const appJson = read('app.json');
  assert.ok(!/restoreState|onSaveInstanceState|UIViewControllerRestoration|NSUserActivity/.test(appJson), 'app config enables no state restoration');
  const layout = read('app/_layout.tsx');
  assert.ok(!layout.includes('useRootNavigationState()'), 'root layout does not wait to restore navigation');
});
