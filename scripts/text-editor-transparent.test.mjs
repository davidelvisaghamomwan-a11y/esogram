import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const textEditor = readFileSync('src/screens/TikTokStyleEditor/TextEditor.tsx', 'utf8');

test('text editor overlay is transparent with only a light dim over the media', () => {
  assert.match(textEditor, /root: \{ \.\.\.StyleSheet\.absoluteFillObject, zIndex: 20, backgroundColor: 'transparent' \}/, 'overlay root is transparent');
  assert.doesNotMatch(textEditor, /root: \{[^}]*backgroundColor: '#000000'/, 'no black page behind the editor');
  assert.match(textEditor, /dim: \{ \.\.\.StyleSheet\.absoluteFillObject, backgroundColor: 'rgba\(0,0,0,0\.30\)' \}/, 'media is dimmed slightly, never hidden');
  assert.match(textEditor, /pointerEvents="none" style=\{styles\.dim\} \/>[\s\S]*?<View style=\{\[styles\.topBar/, 'dim sits under the tools');
  assert.match(textEditor, /styleRow: \{[^}]*backgroundColor: 'transparent' \}/, 'font and colour rows show the picture behind them');
  assert.doesNotMatch(textEditor, /styleRow: \{[^}]*backgroundColor: '#1D1D1D'/, 'no opaque dark row');
});

test('text input stays over the same picture and video; media is never moved into a separate stage', () => {
  assert.doesNotMatch(editor, /editingMediaFrame/, 'picture and video keep the normal editor layout while typing');
  assert.match(editor, /const previewFrameWidth = soundOpen \? screenWidth : videoFrameWidth;/, 'typing does not resize the media frame');
  assert.match(editor, /const previewFrameHeight = soundOpen \? musicPreviewHeight : videoFrameHeight;/, 'typing does not change media height');
  assert.match(editor, /const frame = soundOpen \? previewPhotoFrame : photoFrameForClip\(item\);/, 'photos keep their editor frame while typing');
  assert.match(editor, /shouldPlay=\{playing && \(step === 'edit' \|\| postPreview\)\}/, 'video keeps playing behind the text');
  const photoAt = editor.indexOf('{clip.type === \'photo\' ? (');
  const overlayAt = editor.indexOf('{textEditing && selectedText ? (');
  assert.ok(photoAt > 0 && overlayAt > photoAt, 'text overlay draws after the media (media bottom, text top)');
});

test('the media stays above the keyboard while the picture remains visible', () => {
  assert.match(editor, /<View style=\{\[styles\.root, keyboardLift > 0 && \{ marginBottom: keyboardLift \}\]\}>/, 'root lifts above the keyboard in the create flow, including text editing');
  assert.match(editor, /const textTop = insetTop \+ TEXT_EDITOR_TOOLBAR_HEIGHT;/, 'toolbar sits at the top');
  assert.match(editor, /const textBottom = textBottomInset \+ TEXT_EDITOR_ROW_HEIGHT;/, 'font row sits above the keyboard');
  assert.match(editor, /const visibleHeight = Math\.max\(0, screenHeight - keyboardLift\);/, 'stage height uses the visible area above the keyboard');
  assert.match(editor, /const textStageHeight = Math\.max\(0, visibleHeight - textTop - textBottom\);/, 'text sits in the space between toolbar and font row');
  assert.doesNotMatch(editor, /textImeInset|measureTextIme/, 'no broken IME measuring stage');
});

test('typing updates the text live on the picture with font, colour, size, background and align', () => {
  const block = editor.slice(editor.indexOf('<TextEditor'), editor.indexOf('onDone={closeTextStyles}'));
  assert.match(block, /onChangeText=\{\(value\) => \{[\s\S]*?updateText\(selectedText\.id, \{ text/, 'every letter is written to the overlay');
  assert.match(block, /onUpdate=\{\(patch\) => \{[\s\S]*?updateText\(selectedText\.id, patch\)/, 'font, colour, background, align and size update live');
  assert.match(textEditor, /onChangeText=\{onChangeText\}/, 'input emits each change at once');
  assert.match(textEditor, /onUpdate\(\{ font: font\.id \}\)/, 'font chips update live');
  assert.match(textEditor, /onUpdate\(\{ scale: next \/ TEXT_SIZE_BASE \}\)/, 'size slider updates live');
});

test('Done keeps the text; Cancel or back while typing new text adds nothing', () => {
  assert.match(editor, /function closeTextStyles\(\) \{[\s\S]*?textEditStart\.current = null;[\s\S]*?setEditingTextId\(null\);/, 'Done commits the edit');
  assert.match(editor, /function cancelTextEdit\(\) \{[\s\S]*?if \(start\.isNew\) \{[\s\S]*?removeText\(start\.id\);/, 'Cancel removes a new text');
  assert.match(editor, /else if \(start\.snapshot\) \{[\s\S]*?updateText\(start\.id, \{[\s\S]*?setOverlayTransform\('text', start\.id, \{ x: saved\.x, y: saved\.y/, 'Cancel restores an existing text exactly');
  assert.match(editor, /if \(textEditing\) \{ cancelTextEdit\(\); return; \}/, 'back cancels the edit before closing the editor');
  assert.match(textEditor, /Keyboard\.addListener\('keyboardDidHide', \(\) => latestCancel\.current\(\)\)/, 'closing the keyboard cancels instead of saving new text');
  assert.match(editor, /onCancel=\{cancelTextEdit\}/, 'the overlay passes the cancel handler');
  assert.match(editor, /textEditStart\.current = \{ id: item\.id, isNew: false, snapshot: \{ \.\.\.item \} \};/, 'editing starts from a snapshot');
  assert.match(editor, /setOverlayTransform\('text', item\.id, \{ x: 0\.5, y: 0\.5, rotation: 0 \}\);/, 'existing text edits in the centre of the picture');
});
