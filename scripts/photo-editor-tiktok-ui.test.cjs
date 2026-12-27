const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const chrome = fs.readFileSync('src/screens/TikTokStyleEditor/editorChrome.tsx', 'utf8');
const onlinePanel = fs.readFileSync('src/screens/TikTokStyleEditor/OnlineFiltersPanel.tsx', 'utf8');
const worker = fs.readFileSync('worker/src/index.js', 'utf8');

test('photo editor top bar keeps back arrow and sound pill and hides the settings gear', () => {
  assert.match(editor, /clip\.type === 'photo'\s*\?\s*<View style=\{styles\.topBarSpacer\} \/>\s*:\s*<EditorIcon label="Settings"/);
  assert.match(editor, /soundTitle|soundpill|SoundPill|soundPill/);
  assert.match(editor, /accessibilityLabel="Back"|label="Back"/);
  assert.match(editor, /<GridTool styles=\{styles\} label="Settings" icon="settings-outline"/);
});

test('photo right rail shows the TikTok primary tools and keeps extra tools behind the chevron', () => {
  for (const title of ['Text', 'Stickers', 'Filters', 'Crop', 'Add Yours', 'Save']) {
    assert.match(editor, new RegExp(`railTitle="${title}"`), title);
  }
  const expanded = editor.slice(editor.indexOf('{photoRailExpanded ? ('), editor.indexOf('styles.railToggle'));
  for (const title of ['Adjust', 'Retouch', 'Effects', 'Templates', 'Share', 'More']) {
    assert.match(expanded, new RegExp(`railTitle="${title}"`), title);
  }
  const photoTextAt = editor.lastIndexOf('railTitle="Text"');
  const primary = editor.slice(photoTextAt, editor.indexOf('{photoRailExpanded ? (', photoTextAt));
  for (const title of ['Adjust', 'Retouch', 'Effects', 'Templates', 'Share']) {
    assert.doesNotMatch(primary, new RegExp(`railTitle="${title}"`), `${title} must stay hidden until expanded`);
  }
  assert.match(editor, /setPhotoRailExpanded\(\(value\) => !value\)/);
  assert.match(chrome, /export function EditorIcon\(\{[\s\S]*?railTitle[\s\S]*?\}: \{/);
});

test('photo primary rail actions keep the existing sheets and export wired', () => {
  assert.match(editor, /railTitle="Text"[^>]*onPress=\{\(\) => \{ closeCanvasSheet\(\); onAddText\(\); \}\}/);
  assert.match(editor, /railTitle="Crop"[^>]*onPress=\{\(\) => \{ closeCanvasSheet\(\); setPhotoCropOpen\(true\); \}\}/);
  assert.match(editor, /railTitle="Save"[^>]*onPress=\{\(\) => \{ closeCanvasSheet\(\); void downloadEdited\(\); \}\}/);
  assert.match(editor, /<EditorPhotoCrop clip=\{clip\}/);
  assert.match(editor, /<PhotoRetouchSheet/);
  assert.match(editor, /<TimelineAdjustSheet/);
  assert.match(editor, /renderEffectsPicker\(\)/);
  assert.match(editor, /<TextEditor/);
  assert.match(editor, /<EditorStickerPicker/);
});

test('Add Yours prompt inserts a question card sticker and resets the input', () => {
  assert.match(editor, /type AttachTab = 'stickers' \| 'addYours'/);
  assert.match(editor, /\{ id: 'addYours', label: 'Add Yours' \}/);
  assert.match(editor, /setDrawerTab\('addYours'\)/);
  assert.match(editor, /placeholder="Add yours…"/);
  assert.match(editor, /addAttachmentSticker\('Question', `Add yours: \$\{prompt\}`, '\+'\)/);
  assert.match(editor, /setAddYoursPrompt\(''\)/);
});

test('photo tray uses the black TikTok dock and rectangle Your Story / Next buttons', () => {
  assert.match(editor, /photo=\{clip\.type === 'photo'\}/);
  assert.match(chrome, /photo\?: boolean;/);
  assert.match(chrome, /photo && styles\.dockPhoto/);
  assert.match(chrome, /photo && styles\.publishPhoto/);
  assert.match(chrome, /dockPhoto: \{ backgroundColor: '#000000', borderTopWidth: 0 \}/);
  assert.match(chrome, /publishPhoto: \{ borderRadius: 10 \}/);
  assert.match(chrome, /Your Story/);
});

test('open-source LUT filters are loaded first in the photo filter sheet in larger pages', () => {
  assert.match(onlinePanel, /const PAGE_SIZE = 48;/);
  assert.match(onlinePanel, /initialSource\?: string;/);
  assert.match(onlinePanel, /fetchOnlineFilters\(\{ search: debounced, category, source, page, limit: PAGE_SIZE \}\)/);
  assert.match(onlinePanel, /chip\('Open LUTs', source === 'open'/);
  assert.match(onlinePanel, /SOURCE_LABELS/);
  assert.match(editor, /<OnlineFiltersPanel[\s\S]*?initialSource=\{clip\?\.type === 'photo' \? 'open' : undefined\}/);
  assert.match(worker, /source === 'open' \? rowSource === 'photdev'/);
});
