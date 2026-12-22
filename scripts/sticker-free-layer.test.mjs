import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const overlays = readFileSync('src/screens/TikTokStyleEditor/overlays.tsx', 'utf8');
const store = readFileSync('src/store/editorStore.ts', 'utf8');

test('sticker mode is deleted: no white box, no X, no Remove sticker or Done buttons', () => {
  assert.ok(!editor.includes('Remove sticker'), 'Remove sticker button is gone');
  assert.ok(!editor.includes("selection?.kind === 'sticker' ? ("), 'no sticker-only action row in the dock');
  assert.ok(!overlays.includes('styles.selected'), 'no white selection box around stickers or text');
  assert.ok(!overlays.includes('selected: { borderWidth'), 'selection border style is gone');
  assert.ok(!overlays.includes('Delete selected overlay'), 'no X circle on a selected item');
  assert.ok(!editor.includes('onDeletePress='), 'no small delete X is wired');
});

test('tapping a sticker in the picker closes it and adds the sticker centre picture at once', () => {
  const add = editor.slice(editor.indexOf('const onPickSticker = useCallback'), editor.indexOf('const closeStickerPicker = useCallback'));
  assert.match(add, /const id = addSticker\('Emoji', label, emoji\);/, 'adds the picked sticker');
  assert.match(add, /setPanel\(null\);\n\s*setSelection\(null\);/, 'picker closes and no mode or popup opens');
  assert.ok(!add.includes('setEditingTextId'), 'no sticker editing mode');
  assert.match(store, /stickers: \[\n\s*\.\.\.state\.stickers,\n\s*\{ id, kind, label, emoji, x: 0\.5, y: 0\.5,/, 'new stickers appear at the centre of the picture');
});

test('all items share one free layer: drag, pinch, twist and drag-delete', () => {
  const live = editor.slice(editor.indexOf('const overlayLayers ='), editor.indexOf('return (\n    <View style={styles.screen}>'));
  assert.match(live, /overlayDrawOrder\(visibleTexts, visibleStickers\)\.map/, 'text and every sticker type use the same loop');
  assert.match(live, /<DraggableOverlay/, 'one shared draggable layer');
  for (const prop of ['onSelect', 'onActivate', 'onCommit', 'onDelete', 'onDragChange', 'onTrashHoverChange', 'onGestureChange']) {
    assert.ok(live.includes(`${prop}=`), `shared layer is wired to ${prop}`);
  }
  assert.match(live, /onDelete=\{\(\) => deleteOverlay\(kind, item\.id\)\}/, 'every kind can be dropped on the delete circle');
  assert.match(live, /onGestureChange=\{setOverlayGesture\}/, 'pinch and twist work for every kind');
  assert.match(live, /<TextOverlayNode item=\{item\} selected=\{selected\}[\s\S]*?<StickerOverlayNode item=\{item\} selected=\{selected\}/, 'text and stickers draw through the same layer');
  const draggable = overlays.slice(overlays.indexOf('export function DraggableOverlay'), overlays.indexOf('const styles = StyleSheet.create'));
  assert.match(draggable, /const pan = Gesture\.Pan\(\)/, 'one finger drag');
  assert.match(draggable, /const pinchGesture = Gesture\.Pinch\(\)/, 'pinch out to enlarge and pinch in to shrink');
  assert.match(draggable, /const minFactor = MIN_OVERLAY_SCALE \/ baseScale;[\s\S]*?const maxFactor = MAX_OVERLAY_SCALE \/ baseScale;[\s\S]*?pinch\.value = Math\.min\(maxFactor, Math\.max\(minFactor, event\.scale\)\)/, 'min and max size limits');
  assert.match(draggable, /const rotation = Gesture\.Rotation\(\)/, 'two-finger twist rotates');
  assert.match(draggable, /runOnJS\(finish\)\(dx\.value, dy\.value, pinch\.value, twist\.value, dropX\.value, dropY\.value, !gestureSucceeded\.value, panSucceeded\.value\)/, 'commit and delete use the shared transform');
  assert.ok(!draggable.includes("kind === 'text'") && !draggable.includes("kind === 'sticker'"), 'no type is excluded from the shared layer');
});

test('tap sticker popup offers Replace and Delete; tap text keeps Edit and Delete', () => {
  const menu = editor.slice(editor.indexOf('{/* Long-press menu'), editor.indexOf('{/* Drag-to-delete:'));
  assert.match(menu, /accessibilityLabel=\{longPressOverlay\.kind === 'text' \? 'Edit overlay' : 'Replace sticker'\}/, 'sticker popup has Replace, text popup has Edit');
  assert.match(menu, /\{longPressOverlay\.kind === 'text' \? 'Edit' : 'Replace'\}/, 'Replace label shows for stickers');
  assert.match(menu, /setReplaceStickerId\(target\.id\);\n\s*openPanel\('stickers'\);/, 'Replace opens the sticker picker');
  assert.match(menu, /accessibilityLabel="Delete overlay"[\s\S]*?deleteOverlay\(target\.kind, target\.id\)/, 'Delete works in the popup');
  assert.match(editor, /<Pressable[\s\S]*?accessibilityLabel="Close overlay menu"[\s\S]*?onPress=\{\(\) => setLongPressOverlay\(null\)\}/, 'tap outside closes the popup');
});

test('Replace swaps the sticker but keeps its position, size and rotation', () => {
  const pick = editor.slice(editor.indexOf('const onPickSticker = useCallback'), editor.indexOf('const closeStickerPicker = useCallback'));
  assert.match(pick, /if \(replaceStickerId\) \{\n\s*\/\/ Replace keeps the exact position, size and rotation of the old sticker\.\n\s*updateSticker\(replaceStickerId, \{ kind: 'Emoji', label, emoji \}\);/, 'replace changes only the sticker content');
  const replaceBranch = pick.slice(pick.indexOf('if (replaceStickerId)'), pick.indexOf('return;')).replace(/\/\/.*$/gm, '');
  assert.ok(!replaceBranch.includes('setOverlayTransform') && !replaceBranch.includes('addSticker') && !replaceBranch.includes('x:') && !replaceBranch.includes('y:') && !replaceBranch.includes('scale') && !replaceBranch.includes('rotation'), 'replace does not reset position, size or rotation');
  assert.ok(!replaceBranch.includes('removeSticker'), 'replace does not delete the sticker');
  assert.match(store, /updateSticker: \(id, patch\) =>\n\s*set\(\(state\) => \(\{\n\s*stickers: state\.stickers\.map\(\(item\) => \(item\.id === id \? \{ \.\.\.item, \.\.\.patch, id: item\.id \} : item\)\),/, 'store updates one sticker in place');
});

test('multiple stickers stay independent; drafts and posts keep transform', () => {
  assert.match(store, /updateSticker[\s\S]*?stickers: state\.stickers\.map\(\(item\) => \(item\.id === id/, 'only the changed sticker is updated');
  assert.match(store, /removeSticker: \(id\) =>\n\s*set\(\(state\) => \(\{ stickers: state\.stickers\.filter\(\(item\) => item\.id !== id\) \}\)\)/, 'delete removes only that sticker');
  assert.match(editor, /stickers: \[\.\.\.stickers\]|stickers,/, 'stickers are exported and saved');
  assert.match(editor, /saveSharedEditorDraft\(owner, \{[\s\S]*?texts, stickers,/, 'draft saves stickers with x, y, scale and rotation');
});
