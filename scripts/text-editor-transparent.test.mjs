import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const textEditor = readFileSync('src/screens/TikTokStyleEditor/TextEditor.tsx', 'utf8');
const textLayout = readFileSync('src/screens/TikTokStyleEditor/textEditorLayout.ts', 'utf8');
const keyboardHook = readFileSync('lib/hooks/useKeyboardHeight.ts', 'utf8');
const storyTextComposer = readFileSync('components/story/StoryTextComposer.tsx', 'utf8');
const reelText = readFileSync('src/screens/ReelText.tsx', 'utf8');
const { computeTextEditorLayout, fitMediaFrame, placeMediaFrame, TEXT_EDITOR_ROWS_HEIGHT, TEXT_EDITOR_TOOLBAR_HEIGHT } = await import('../src/screens/TikTokStyleEditor/textEditorLayout.ts');

test('text editor overlay is transparent with only a light dim over the media', () => {
  assert.match(textEditor, /root: \{ \.\.\.StyleSheet\.absoluteFillObject, zIndex: 20, backgroundColor: 'transparent' \}/, 'overlay root is transparent');
  assert.doesNotMatch(textEditor, /root: \{[^}]*backgroundColor: '#000000'/, 'no black page behind the editor');
  assert.match(textEditor, /dim: \{ \.\.\.StyleSheet\.absoluteFillObject, backgroundColor: 'rgba\(0,0,0,0\.30\)' \}/, 'media is dimmed slightly, never hidden');
  assert.match(textEditor, /pointerEvents="none" style=\{styles\.dim\} \/>[\s\S]*?<View style=\{\[styles\.topBar/, 'dim sits under the tools');
  assert.match(textEditor, /styleRow: \{[^}]*backgroundColor: 'transparent' \}/, 'font and colour rows show the picture behind them');
  assert.doesNotMatch(textEditor, /styleRow: \{[^}]*backgroundColor: '#1D1D1D'/, 'no opaque dark row');
});

test('small phone and tall keyboard keep the whole picture between toolbar and both rows', () => {
  const phone = { screenHeight: 800, keyboardLift: 360, keyboardHeight: 360, insetTop: 24, insetBottom: 20, platform: 'android' };
  const open = computeTextEditorLayout(phone);
  assert.equal(open.top, 24 + TEXT_EDITOR_TOOLBAR_HEIGHT);
  assert.equal(open.bottomInset, 0, 'rows sit on the keyboard edge when open');
  assert.equal(open.bottom, TEXT_EDITOR_ROWS_HEIGHT, 'font row and colour row take fixed space');
  assert.equal(open.stageHeight, 800 - 360 - open.top - open.bottom);
  assert.ok(open.stageHeight > 0);
  assert.equal(open.top + open.stageHeight + open.bottom, open.visibleHeight, 'stage ends at the top of the rows, nothing under the keys');

  const photo = fitMediaFrame({ containerWidth: 360, containerHeight: open.stageHeight, ratio: 4 / 5 });
  const placed = placeMediaFrame({ screenWidth: 360, stageTop: open.top, stageHeight: open.stageHeight, width: photo.width, height: photo.height });
  assert.ok(placed.y >= open.top, 'picture starts below the top toolbar');
  assert.ok(placed.y + placed.height <= open.top + open.stageHeight + 0.001, 'whole picture stays above both rows and the keyboard');
  assert.ok(placed.x >= 0 && placed.x + placed.width <= 361, 'whole picture stays inside the screen width');
  assert.ok(Math.abs(placed.width / placed.height - 4 / 5) < 0.001, 'photo keeps its aspect ratio');

  const video = fitMediaFrame({ containerWidth: 360, containerHeight: open.stageHeight, ratio: 9 / 16 });
  assert.ok(video.height <= open.stageHeight + 0.001 && video.width <= 360, 'video fits without cropping');
  assert.ok(video.width > 0 && video.height > 0);
});

test('closed keyboard returns the canvas to full size while keeping layout tokens', () => {
  const closed = computeTextEditorLayout({ screenHeight: 800, keyboardLift: 0, keyboardHeight: 0, insetTop: 24, insetBottom: 20, platform: 'android' });
  assert.equal(closed.visibleHeight, 800);
  assert.equal(closed.bottomInset, 20, 'rows respect the bottom safe area when the keyboard is closed');
  assert.equal(closed.stageHeight, 800 - closed.top - closed.bottom);
  assert.ok(closed.stageHeight > 400, 'canvas gets the full height back');
});

test('keyboard height uses the real keyboard top edge on Android', () => {
  assert.match(keyboardHook, /screenY/, 'Android keyboard events use screenY');
  assert.match(keyboardHook, /Dimensions\.get\('screen'\)\.height/, 'covered height uses screen height');
  assert.match(keyboardHook, /screenHeight - \(screenY as number\)/, 'covered height reaches the screen bottom');
  assert.match(keyboardHook, /Math\.max\(height,/, 'suggestion bar and system bar stay covered');
});

test('media frame resizes to the text editing stage and moves up above the keyboard', () => {
  assert.match(textLayout, /export function computeTextEditorLayout/, 'layout calculation is shared and testable');
  assert.match(textLayout, /export function fitMediaFrame/, 'media fits the stage without cropping');
  assert.match(editor, /computeTextEditorLayout\(\{/, 'editor uses the shared text layout');
  assert.match(editor, /const photoStageHeight = textEditing\s*\n\s*\? Math\.max\(1, textStageHeight\)/, 'photo stage shrinks to the typing area');
  assert.match(editor, /const videoStageHeight = textEditing\s*\n\s*\? Math\.max\(1, textStageHeight\)/, 'video stage shrinks to the typing area');
  assert.match(editor, /fitMediaFrame\(\{ containerWidth: screenWidth, containerHeight: videoStageHeight, ratio: videoRatioValue \}\)/, 'video frame fits whole media in stage');
  assert.match(editor, /: textEditing\s*\n\s*\? \{ top: textTop, bottom: textBottom, justifyContent: 'center' \}/, 'video stage sits between toolbar and style rows');
  assert.match(editor, /textEditing && \{ flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: textStageHeight, marginTop: textTop \}/, 'photo stage sits between toolbar and style rows');
  assert.match(editor, /placeMediaFrame\(\{[\s\S]*?stageTop: textTop,[\s\S]*?stageHeight: textStageHeight/, 'editable frame geometry follows the visible media');
  assert.match(editor, /frame=\{editingMediaFrame\}/, 'editable text is placed on the visible media frame');
});

test('font row and colour row stay visible and tappable above the keyboard', () => {
  assert.match(textEditor, /testID="text-font-row"/, 'font row stays mounted');
  assert.match(textEditor, /testID="text-color-row"/, 'colour row stays mounted');
  assert.doesNotMatch(textEditor, /panel === 'font' \? <View style=\{\[styles\.styleRow/, 'rows are not mutually exclusive');
  assert.match(textEditor, /rows: \{ position: 'absolute', left: 0, right: 0, height: TEXT_EDITOR_ROW_HEIGHT \* 2 \}/, 'rows stack directly above the keyboard');
  assert.match(textEditor, /style=\{\[styles\.rows, \{ bottom: bottomInset \}\]\}/, 'rows use the keyboard-aware bottom inset');
  assert.match(textEditor, /styleRow: \{ height: TEXT_EDITOR_ROW_HEIGHT, backgroundColor: 'transparent' \}/, 'both rows are full height');
  const rowBlock = textEditor.slice(textEditor.indexOf('styles.rows'), textEditor.indexOf('const styles'));
  assert.equal((rowBlock.match(/keyboardShouldPersistTaps="always"/g) ?? []).length >= 2, true, 'both rows keep the keyboard open while swiping');
  assert.match(textEditor, /onUpdate\(\{ font: font\.id \}\); keepTyping\(\);/, 'font taps keep typing');
  assert.match(textEditor, /onPress=\{\(\) => \{ onUpdate\(\{ color \}\); keepTyping\(\); \}\}/, 'colour taps keep typing');
});

test('typed text stays on the picture and the cursor stays inside the visible frame', () => {
  assert.match(textEditor, /frameBox: \{ position: 'absolute' \}/, 'editable layer covers the resized media');
  assert.match(textEditor, /left: anchorX,\s*\n\s*top: anchorY,/, 'text is anchored at its saved x/y on the picture');
  assert.match(textEditor, /const anchorX = clamp\(item\.x \* frameWidth/, 'x is clamped to the visible frame');
  assert.match(textEditor, /const anchorY = clamp\(item\.y \* frameHeight/, 'low text shifts up so it and the cursor stay visible');
  assert.match(textEditor, /textOverlayStyle\(item, frameWidth, frameHeight\)/, 'font size follows the displayed picture width');
  assert.match(textEditor, /cursorColor=\{CARET\}/, 'cursor keeps a visible colour');
  assert.match(textEditor, /sizeSlider: \{ position: 'absolute', top: 8, bottom: 8, right: 4, width: 48 \}/, 'size slider fits the typing stage height');
});

test('typing updates live and Done preserves the exact position, size and rotation', () => {
  const block = editor.slice(editor.indexOf('<TextEditor'), editor.indexOf('onDone={closeTextStyles}'));
  assert.match(block, /onChangeText=\{\{?\(?value\)? => \{?[\s\S]*?updateText\(selectedText\.id, \{ text/, 'every letter is written to the overlay');
  assert.match(block, /onUpdate=\{\(patch\) => \{[\s\S]*?updateText\(selectedText\.id, patch\)/, 'font, colour, background, align and size update live');
  assert.match(textEditor, /onChangeText=\{onChangeText\}/, 'input emits each change at once');
  assert.match(textEditor, /onUpdate\(\{ font: font\.id \}\)/, 'font chips update live');
  assert.match(textEditor, /onUpdate\(\{ scale: next \/ TEXT_SIZE_BASE \}\)/, 'size slider updates live');
  assert.match(editor, /textEditStart\.current = \{ id: item\.id, isNew: false, snapshot: \{ \.\.\.item \} \};/, 'editing starts from a snapshot');
  assert.doesNotMatch(editor, /setOverlayTransform\('text', item\.id, \{ x: 0\.5, y: 0\.5, rotation: 0 \}\)/, 'opening edit does not move or rotate the text');
  assert.match(editor, /function closeTextStyles\(\) \{[\s\S]*?textEditStart\.current = null;[\s\S]*?animateCanvasLayout\(\);[\s\S]*?setEditingTextId\(null\);/, 'Done keeps the current position and animates the canvas back');
  assert.match(editor, /function cancelTextEdit\(\) \{[\s\S]*?setOverlayTransform\('text', start\.id, \{ x: saved\.x, y: saved\.y, scale: saved\.scale, rotation: saved\.rotation \}\);/, 'Cancel restores the exact snapshot');
  assert.match(editor, /if \(start\.isNew\) \{[\s\S]*?removeText\(start\.id\);/, 'Cancel removes a new text');
});

test('closing the keyboard does not throw away what the user typed', () => {
  assert.doesNotMatch(textEditor, /keyboardDidHide', \(\) => latestCancel\.current\(\)/, 'keyboard hide no longer cancels the edit');
  assert.match(textEditor, /const timer = setTimeout\(\(\) => inputRef\.current\?\.focus\(\), 60\);/, 'editor still focuses the input when opened');
  assert.match(editor, /const animateCanvasLayout = useCallback\(\(\) => \{[\s\S]*?LayoutAnimation\.configureNext\(LayoutAnimation\.Presets\.easeInEaseOut\);/, 'canvas changes animate');
  assert.match(editor, /function closeTextStyles\(\) \{[\s\S]*?animateCanvasLayout\(\);[\s\S]*?Keyboard\.dismiss\(\);/, 'Done animates when the keyboard closes');
});

test('other media text editors also lift above the keyboard', () => {
  assert.match(storyTextComposer, /useKeyboardPadding\(\)/, 'story text composer measures keyboard padding');
  assert.match(storyTextComposer, /keyboardPad > 0 && \{ marginBottom: keyboardPad \}/, 'story composer rows lift above the keyboard');
  assert.match(reelText, /useKeyboardPadding\(\)/, 'legacy reel text screen measures keyboard padding');
  assert.match(reelText, /keyboardPad > 0 && \{ marginBottom: keyboardPad \}/, 'legacy reel text screen lifts above the keyboard');
  assert.match(reelText, /keyboardShouldPersistTaps="always"/, 'legacy reel font row stays tappable while typing');
});
