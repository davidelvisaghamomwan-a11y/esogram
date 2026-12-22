import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const overlays = readFileSync('src/screens/TikTokStyleEditor/overlays.tsx', 'utf8');

test('normal editor has no delete or trash icon on its own', () => {
  assert.ok(!overlays.includes('Delete selected overlay'), 'no small X delete button on overlays');
  assert.ok(!overlays.includes('deleteButton'), 'the selected overlay has no delete icon');
  assert.ok(!editor.includes('onDeletePress='), 'the editor does not pass an overlay delete button');
  assert.match(editor, /\{dragging \? \(\n\s*<View pointerEvents="none" style=\{\[styles\.trashZone/, 'the trash circle appears only while dragging');
});

test('dragging any overlay shows one bottom-centre dark grey circle with a white trash icon', () => {
  const trash = editor.slice(editor.indexOf('{/* Drag-to-delete:'), editor.indexOf('/** A glass bottom sheet'));
  assert.ok(!trash.includes("selection?.kind === 'sticker'"), 'the circle shows for text, stickers, GIF, mention and location');
  assert.match(trash, /styles\.trashScrim/, 'bottom tools and caption dim behind the circle');
  assert.match(trash, /styles\.trashCircle/, 'one round delete target');
  assert.match(trash, /name="trash-outline" size=\{28\} color=\{trashHover \? '#FF2D55' : SOLID_WHITE\}/, 'white trash icon, red on hover');
  assert.match(editor, /trashCircle: \{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#3A3A3C'/, '64dp dark grey circle');
  assert.match(editor, /trashCircleActive: \{ backgroundColor: '#FFFFFF', transform: \[\{ scale: 1\.18 \}\] \}/, 'hovered circle turns white and grows');
  assert.match(editor, /trashScrim: \{[^}]*zIndex: 70, elevation: 70 \}/, 'bottom dim sits over the editor tools');
  assert.match(editor, /trashZone: \{[^}]*zIndex: 101, elevation: 101 \}/, 'delete circle stays on top of everything');
  assert.match(overlays, /const over =\n\s*event\.absoluteY > window\.height - TRASH_ZONE_HEIGHT &&\n\s*Math\.abs\(event\.absoluteX - window\.width \/ 2\) <= TRASH_HALF_WIDTH;/, 'hover is matched to the bottom-centre circle');
});

test('hovering the circle shrinks the item toward it, gives a small haptic, and resets when dragged away', () => {
  assert.match(overlays, /import \{ lightHaptic \} from '@\/lib\/haptics';/);
  assert.match(overlays, /if \(over\) lightHaptic\(\);/, 'small vibration when the finger enters the circle');
  assert.match(overlays, /hovered \? 1 : 0, \{ duration: 140 \}/, 'smooth shrink and grow');
  assert.match(overlays, /\{ scale: pinch\.value \* \(1 - 0\.55 \* hoverAnim\.value\) \}/, 'the dragged item shrinks over the circle');
  assert.match(overlays, /if \(over !== hoveredRef\.current\) \{[\s\S]*?setHovered\(over\);/, 'leaving the circle resets the size');
});

test('release over the circle deletes only the dragged item; release elsewhere keeps it', () => {
  assert.match(editor, /onDelete=\{\(\) => deleteOverlay\(kind, item\.id\)\}/, 'every overlay kind can be dropped on the circle');
  assert.match(overlays, /if \(moved && current\.onDelete && isOverTrash\(fx, fy, window\.width, window\.height\)\) \{\n\s*current\.onDelete\(\);\n\s*return;\n\s*\}/, 'only a drop over the circle deletes');
  assert.match(overlays, /current\.onCommit\(\{[\s\S]*?x: current\.x \+ tx \/ unitWidth,/, 'a drop elsewhere commits the new position');
  assert.match(editor, /setSelection\(\(current\) => \(current && current\.id === id \? null : current\)\);/, 'delete clears only the deleted item selection');
  assert.match(editor, /const removeText = useCallback|removeText\(id\);/, 'text delete removes that one text');
  assert.match(editor, /removeSticker\(id\);/, 'sticker delete removes that one sticker');
});

test('a cancelled drag returns the item and hides the circle', () => {
  assert.match(overlays, /const finish = useCallback\(\n\s*\(tx: number, ty: number, pinchFactor: number, twistDelta: number, fx: number, fy: number, cancelled: boolean\) => \{/, 'finish knows a cancelled drag');
  assert.match(overlays, /if \(cancelled\) return;/, 'cancelled drags do not commit or delete');
  assert.match(overlays, /\.onFinalize\(\(_event, success\) => \{\n\s*endGesture\(success\);\n\s*\}\);/, 'gesture cancel is passed to finish');
  assert.match(overlays, /runOnJS\(finish\)\(dx\.value, dy\.value, pinch\.value, twist\.value, dropX\.value, dropY\.value, !success\)/, 'a cancelled gesture is flagged');
});

test('a tap without drag opens the Edit/Delete popup, not the delete circle', () => {
  const live = editor.slice(editor.indexOf('const overlayLayers ='), editor.indexOf('return (\n    <View style={styles.screen}>'));
  assert.match(live, /onSelect=\{\(\) => \{\n\s*\/\/ A tap without a drag opens the Edit\/Delete popup; no delete circle\./, 'tap opens popup');
  assert.match(live, /setLongPressOverlay\(\{ kind, id: item\.id \}\);\n\s*\}\}/, 'popup shows for the tapped item');
  assert.match(editor, /accessibilityLabel=\{longPressOverlay\.kind === 'text' \? 'Edit overlay' : 'Replace sticker'\}[\s\S]*?accessibilityLabel="Delete overlay"/, 'popup has Edit/Replace and Delete');
  assert.match(editor, /if \(target\.kind === 'text'\) \{[\s\S]*?startTextEdit\(text\);/, 'Edit on text returns the transparent text overlay');
  assert.match(editor, /deleteOverlay\(target\.kind, target\.id\);/, 'Delete in the popup removes the item');
});
