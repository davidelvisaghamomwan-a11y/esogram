const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const ts = require('typescript');
const React = require('react');
const compile = s => ts.transpileModule(s, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const load = (path, requireFn) => { const mod = { exports: {} }; new Function('require', 'module', 'exports', compile(fs.readFileSync(path, 'utf8')))(requireFn, mod, mod.exports); return mod.exports; };

test('All grid has exactly one first shortcut with the newest draft and retains gallery order', () => {
  const { galleryEntries } = load('src/lib/galleryDrafts.ts', () => { throw Error('unexpected import'); });
  const media = [{ id: 'video' }, { id: 'photo' }];
  const drafts = [{ draftId: 'older', updatedAt: 1 }, { draftId: 'newest', updatedAt: 9 }, { draftId: 'middle', updatedAt: 5 }];
  const rows = galleryEntries(media, drafts, true);
  assert.deepEqual(rows.map(row => row.kind), ['drafts', 'media', 'media']);
  assert.equal(rows[0].latest.draftId, 'newest');
  assert.equal(rows[0].count, 3);
  assert.deepEqual(rows.slice(1).map(row => row.media.id), ['video', 'photo']);
  assert.deepEqual(galleryEntries(media, [], true).map(row => row.kind), ['media', 'media']);
  assert.deepEqual(galleryEntries(media, drafts, false).map(row => row.kind), ['media', 'media']);
  assert.deepEqual(galleryEntries([], drafts, true).map(row => row.kind), ['drafts']);
});

test('the shortcut displays the count and calls its drafts-screen action', () => {
  const components = load('src/components/DraftShortcutTile.tsx', id => {
    if (id === 'react/jsx-runtime') return require(id);
    if (id === 'react-native') return { StyleSheet: { create: x => x }, Text: 'text' };
    if (id === '@/components/SmartPressable') return { SmartPressable: 'button' };
    if (id === '@/lib/theme') return { useTheme: () => ({ skeleton:'gray', overlayText:'white', mediaBackground:'black' }) };
    if (id === './DraftThumbnail') return { DraftThumbnail: 'thumbnail' };
    throw Error(id);
  });
  let opened = 0;
  const tile = components.DraftShortcutTile({ latest: { draftId:'new' }, count: 3, size: 100, onPress: () => opened++ });
  assert.equal(tile.props.accessibilityLabel, 'Open drafts, 3 drafts');
  assert.equal(tile.props.children[1].props.children, 'Draft • 3');
  assert.equal(tile.props.children[0].props.item.draftId, 'new');
  tile.props.onPress();
  assert.equal(opened, 1);
  assert.equal(components.DraftShortcutTile({ latest:{}, count:1, size:100, onPress() {} }).props.children[1].props.children, 'Draft');
});

test('picker connects the shortcut independently of gallery selection and drafts list confirms deletion', () => {
  const picker = fs.readFileSync('src/components/MediaGalleryPicker.tsx', 'utf8');
  const list = fs.readFileSync('app/create/drafts.tsx', 'utf8');
  assert.match(picker, /galleryEntries\(assets, projects, draftsEnabled && tab === 'all'\)/);
  assert.match(picker, /<DraftShortcutTile[\s\S]*?onPress=\{\(\) => onOpenDrafts\?\.\(\)\}/);
  assert.match(list, /onLongPress=\{\(\) => \{ setEditing\(true\); toggle\(item\.draftId\)/);
  assert.match(list, /Confirm delete/);
  assert.match(list, /loadSharedEditorDraft\(item\)/);
});

test('loading an existing video project preserves active clip, playhead and edits', async () => {
  const module = load('src/screens/TikTokStyleEditor/editorDraft.ts', id => {
    if (id === '@react-native-async-storage/async-storage') return { default: {} };
    if (id === 'expo-file-system/legacy') return { getInfoAsync: async () => ({ exists: true }) };
    if (id === 'expo-crypto') return { randomUUID: () => 'uuid' };
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    throw Error(id);
  });
  const project = { draftId:'draft-1', currentClip:1, playhead:8, caption:'saved', effectId:'sparkle', effectStrength:38, clips:[
    { id:'first', uri:'file:///1.mp4', type:'video', start:1, end:4 },
    { id:'second', uri:'file:///2.mp4', type:'video', start:3, end:9 },
  ], texts:[{ text:'hello' }] };
  const loaded = await module.loadSharedEditorDraft(project);
  assert.equal(loaded.draftId, 'draft-1');
  assert.equal(loaded.currentClip, 1);
  assert.equal(loaded.playhead, 8);
  assert.equal(loaded.effectId, 'sparkle');
  assert.equal(loaded.effectStrength, 38);
  assert.deepEqual(loaded.clips, project.clips);
  assert.deepEqual(loaded.texts, project.texts);
  assert.notEqual(loaded, project);
});

test('draft storage preserves candidate curve metadata across save, reload and a failed overwrite', async () => {
  const values = new Map();
  const files = new Map([['file:///source.mp4', 'original video'], ['file:///a.jpg', 'photo a'], ['file:///b.jpg', 'photo b']]);
  let sequence = 0, failCopy = false;
  const storage = {
    getItem: async key => values.get(key) ?? null,
    getAllKeys: async () => [...values.keys()],
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async key => { values.delete(key); },
  };
  const fileSystem = {
    documentDirectory: 'file:///private/',
    makeDirectoryAsync: async () => {},
    getInfoAsync: async uri => ({ exists: files.has(uri) }),
    copyAsync: async ({ from, to }) => {
      if (failCopy || !files.has(from)) throw Error('copy failed');
      files.set(to, files.get(from));
    },
    deleteAsync: async folder => { for (const key of files.keys()) if (key.startsWith(folder)) files.delete(key); },
  };
  const module = load('src/screens/TikTokStyleEditor/editorDraft.ts', id => {
    if (id === '@react-native-async-storage/async-storage') return { default: storage };
    if (id === 'expo-file-system/legacy') return fileSystem;
    if (id === 'expo-crypto') return { randomUUID: () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}` };
    if (id === 'react-native') return { Platform: { OS: 'android' } };
    throw Error(id);
  });
  // Candidate data is synthetic: the editor does not yet create or apply it.
  const firstCurve = [{ source: 0, rate: 0.5 }, { source: 0.5, rate: 2 }, { source: 1, rate: 1 }];
  const secondCurve = [{ source: 0, rate: 1 }, { source: 1, rate: 0.5 }];
  const original = { currentClip: 1, playhead: 2, speed: 1, clips: [
    { id: 'first', uri: 'file:///source.mp4', type: 'video', sourceDuration: 10, start: 1, end: 4, speedCurve: firstCurve },
    { id: 'second', uri: 'file:///source.mp4', type: 'video', sourceDuration: 10, start: 4, end: 8, speedCurve: secondCurve, voicePitch: 1.5 },
  ] };
  const before = JSON.stringify(original);
  await module.saveSharedEditorDraft('owner', original, 'name');
  const [saved] = await module.listProjects('owner', 'name');
  const restored = await module.loadSharedEditorDraft(saved);
  assert.deepEqual(restored.clips.map(clip => clip.speedCurve), [firstCurve, secondCurve]);
  assert.deepEqual(restored.clips.map(clip => clip.voicePitch), [undefined, 1.5]);
  assert.deepEqual(restored.clips.map(clip => [clip.start, clip.end]), [[1, 4], [4, 8]]);
  assert.equal(restored.currentClip, 1);
  assert.equal(restored.playhead, 2);
  assert.equal(restored.clips[0].uri, restored.clips[1].uri);
  assert.notEqual(restored.clips[0].uri, original.clips[0].uri);
  assert.equal(files.get('file:///source.mp4'), 'original video');
  assert.equal(JSON.stringify(original), before);
  const persistedBefore = values.get([...values.keys()][0]);
  failCopy = true;
  await assert.rejects(module.saveSharedEditorDraft('owner', restored, 'name'), /copy failed/);
  assert.equal(values.get([...values.keys()][0]), persistedBefore);
  const [afterFailure] = await module.listProjects('owner', 'name');
  assert.deepEqual((await module.loadSharedEditorDraft(afterFailure)).clips.map(clip => clip.speedCurve), [firstCurve, secondCurve]);
  failCopy = false;
  const beat = { audioId: 'song', clipIds: ['photo-a', 'photo-b'], boundaries: [2500], startMs: 1000, durationMs: 5000 };
  const photos = { clips: [{ id: 'photo-a', type: 'photo', uri: 'file:///a.jpg' },
    { id: 'photo-b', type: 'photo', uri: 'file:///b.jpg' }], photoBeat: beat };
  await module.saveSharedEditorDraft('photo-owner', photos, 'name');
  const [savedPhoto] = await module.listProjects('photo-owner', 'name');
  const restoredPhoto = await module.loadSharedEditorDraft(savedPhoto);
  const { restorePhotoBeatDraft } = load('lib/media/photoMusic.ts', () => { throw Error('unexpected import'); });
  const restoredBeat = restorePhotoBeatDraft(restoredPhoto.photoBeat, restoredPhoto.clips, 'song');
  assert.deepEqual(restoredBeat.boundaries, [2500]);
  assert.deepEqual(restoredBeat.uris, restoredPhoto.clips.map(clip => clip.uri));
  assert.notEqual(restoredBeat.uris[0], photos.clips[0].uri);
  assert.equal(restorePhotoBeatDraft(restoredPhoto.photoBeat, [...restoredPhoto.clips].reverse(), 'song'), null);
  assert.equal(restorePhotoBeatDraft(restoredPhoto.photoBeat, restoredPhoto.clips, 'different-song'), null);
  assert.equal(restorePhotoBeatDraft({ ...beat, boundaries: [6000] }, restoredPhoto.clips, 'song'), null);
});
