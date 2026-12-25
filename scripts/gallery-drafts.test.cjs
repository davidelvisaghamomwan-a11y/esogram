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
  const project = { draftId:'draft-1', currentClip:1, playhead:8, caption:'saved', clips:[
    { id:'first', uri:'file:///1.mp4', type:'video', start:1, end:4 },
    { id:'second', uri:'file:///2.mp4', type:'video', start:3, end:9 },
  ], texts:[{ text:'hello' }] };
  const loaded = await module.loadSharedEditorDraft(project);
  assert.equal(loaded.draftId, 'draft-1');
  assert.equal(loaded.currentClip, 1);
  assert.equal(loaded.playhead, 8);
  assert.deepEqual(loaded.clips, project.clips);
  assert.deepEqual(loaded.texts, project.texts);
  assert.notEqual(loaded, project);
});
