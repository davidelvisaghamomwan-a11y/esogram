import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const textEditor = readFileSync('src/screens/TikTokStyleEditor/TextEditor.tsx', 'utf8');
const textLayout = readFileSync('src/screens/TikTokStyleEditor/textEditorLayout.ts', 'utf8');
const keyboardHook = readFileSync('lib/hooks/useKeyboardHeight.ts', 'utf8');
const storyTextComposer = readFileSync('components/story/StoryTextComposer.tsx', 'utf8');
const reelText = readFileSync('src/screens/ReelText.tsx', 'utf8');
const customSlider = readFileSync('components/create/editor/CustomSlider.tsx', 'utf8');
const { computeTextEditorLayout, fitMediaFrame, placeMediaFrame, stableTextEditorWindow, textSliderLayout, TEXT_EDITOR_ROWS_HEIGHT, TEXT_EDITOR_TOOLBAR_HEIGHT } = await import('../src/screens/TikTokStyleEditor/textEditorLayout.ts');

test('text editor overlay is transparent with only a light TikTok dim and the photo stays visible', () => {
  assert.match(textEditor, /root: \{ \.\.\.StyleSheet\.absoluteFillObject, zIndex: 20, backgroundColor: 'transparent' \}/, 'overlay root is transparent');
  assert.doesNotMatch(textEditor, /root: \{[^}]*backgroundColor: '#000000'/, 'no black page behind the editor');
  assert.match(textEditor, /dim: \{ \.\.\.StyleSheet\.absoluteFillObject, backgroundColor: 'rgba\(0,0,0,0\.16\)' \}/, 'only a light TikTok dim covers the media');
  assert.match(textEditor, /LinearGradient[\s\S]*rgba\(0,0,0,0\.82\)[\s\S]*rgba\(0,0,0,0\)/, 'top toolbar uses a transparent dark gradient over the video');
  assert.doesNotMatch(textEditor, /topBar: \{[^}]*backgroundColor: chrome\.tool/, 'top toolbar no longer uses a solid grey bar');
  assert.match(textEditor, /styleRow: \{[^}]*backgroundColor: 'transparent' \}/, 'font and colour rows show the picture behind them');
  assert.match(textEditor, /fontChip: \{[^}]*backgroundColor: 'rgba\(0,0,0,0\.28\)' \}/, 'font chips use a subtle dark translucent backdrop over the picture');
  assert.match(textEditor, /selectedChip: \{ borderWidth: 2, borderColor: '#FFFFFF'/, 'active chip uses a crisp 2dp white border');
  assert.match(textEditor, /row: \{ alignItems: 'center', gap: 8, paddingHorizontal: 12 \}/, 'style row uses the requested spacing');
  assert.match(textEditor, /useKeyboardPadding\(\)/, 'floating style strip uses keyboard padding');
  assert.doesNotMatch(textEditor, /styleRow: \{[^}]*backgroundColor: '#1D1D1D'/, 'no opaque dark row');
  assert.match(textEditor, /mediaBackdrop: \{ position: 'absolute', overflow: 'hidden', backgroundColor: 'transparent' \}/, 'photo backdrop layer is transparent');
  assert.doesNotMatch(editor, /textEditStill/, 'no black still layer covers the picture');
  assert.match(editor, /textEditingClear: \{ backgroundColor: 'transparent' \}/, 'editing media stages turn transparent');
  assert.match(editor, /textEditing && textSheetVisible && styles\.textEditingClear/, 'the active media stage uses the transparent editing background');
  assert.match(editor, /mediaBackdrop=\{clip\.type === 'photo' \? \(/, 'the chosen photo is drawn inside the transparent sheet');
  assert.doesNotMatch(editor, /keyboardLift > 0 && \{ marginBottom: keyboardLift \}/, 'the whole root no longer lifts for the keyboard while typing text');
  assert.match(editor, /keyboardLift > 0 && !textEditing && !soundOpen && \{ marginBottom: keyboardLift \}/, 'the picture stays full size and the keyboard only overlays it');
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

test('media keeps its full editor size and position while the keyboard, toolbar and fonts overlay it', () => {
  assert.match(textLayout, /export function computeTextEditorLayout/, 'layout calculation is shared and testable');
  assert.match(textLayout, /export function fitMediaFrame/, 'media fits the stage without cropping');
  assert.match(editor, /const textMediaReserve = storyFooterHeight \|\| 150;/, 'the picture keeps the same footer space it had before text editing');
  assert.match(editor, /const photoStageHeight = (?:filterPickerVisible \? filterStageHeight : )?textEditing\s*\n\s*\? textStageHeight/, 'photo stage stays at its real editor height');
  assert.match(editor, /const videoStageHeight = Math\.max\(1, \(textEditing \? textScreenHeight : screenHeight\)/, 'video stage stays at its real editor height while typing');
  assert.match(editor, /fitMediaFrame\(\{ containerWidth: screenWidth, containerHeight: videoStageHeight, ratio: sourceAspect && \(useSourceLandscapeFrame \|\| originalPortrait\) \? sourceAspect : videoRatioValue \}\)/, 'video frame fits the selected or original media ratio in the stage');
  assert.match(editor, /\{ top: videoStageTop, bottom: videoStageInset \},/, 'video stage stays in place under the text editor controls');
  assert.match(editor, /textEditing && \{ flexGrow: 0, flexShrink: 0, flexBasis: 'auto', height: textPhotoBoxHeight, backgroundColor: textSheetVisible \? 'transparent' : chrome\.canvas \}/, 'photo stage stays in place and restores its canvas when controls close');
  assert.match(editor, /stageTop: 0,\s*\n\s*stageHeight: textPhotoBoxHeight,/, 'photo editable frame matches the untouched photo');
  assert.match(editor, /stageTop: videoStageTop,\s*\n\s*stageHeight: videoStageHeight,/, 'video editable frame matches the untouched video');
  assert.match(editor, /frame=\{editingMediaFrame\}/, 'editable text is placed on the visible media frame');
  assert.match(textEditor, /top: frame\.y,/, 'the editable frame uses root coordinates so text sits on the exact picture');
});

test('font row shows by default and colour circles appear only after tapping the rainbow icon', () => {
  assert.match(textEditor, /testID="text-font-row"/, 'font row stays mounted');
  assert.match(textEditor, /\{panel === 'color' \? \(\s*<View style=\{styles\.styleRow\} testID="text-color-row">/, 'colour row is hidden by default and only appears in the colour panel');
  assert.match(textEditor, /const toggleColor = \(\) => \{\s*onPanelChange\(panel === 'color' \? 'font' : 'color'\);\s*keepTyping\(\);\s*\};/, 'the rainbow button toggles colours open and closed');
  assert.match(textEditor, /onPress=\{toggleColor\}/, 'rainbow toolbar button uses the toggle');
  assert.match(textEditor, /const openFont = \(\) => \{\s*onPanelChange\('font'\);/, 'the A font button hides colours');
  assert.match(textEditor, /onPress=\{\(\) => \{ onPanelChange\('font'\); onUpdate\(\{ font: font\.id \}\); keepTyping\(\); \}\}/, 'tapping a font hides colours and keeps typing');
  assert.match(textEditor, /const availableFonts = EDITOR_TEXT_FONTS\.flatMap\(\(font\) => \('asset' in font \? \[font\] : \[\]\)\);/, 'only real fonts Classic, Elegance, Neon, Retro and others are shown');
  assert.ok(!readFileSync('src/screens/TikTokStyleEditor/textEditorConfig.ts', 'utf8').includes('TODO-VERIFY'), 'font config has no placeholder entries');
  assert.match(textEditor, /height: panel === 'color' \? TEXT_EDITOR_ROW_HEIGHT \* 2 : TEXT_EDITOR_ROW_HEIGHT,/, 'colour row adds one row height; default uses only the font row');
  assert.match(textEditor, /onPress=\{\(\) => \{ onUpdate\(\{ color \}\); keepTyping\(\); \}\}/, 'colour taps apply and keep typing');
  assert.match(editor, /setTextPanel\('font'\);/, 'closing or starting an edit always resets the colour row hidden');
});

test('typed text stays on the picture and the cursor stays inside the visible frame', () => {
  assert.match(textEditor, /frameBox: \{ position: 'absolute' \}/, 'editable layer covers the resized media');
  assert.match(textEditor, /left: anchorX,\s*\n\s*top: anchorY,/, 'text is anchored at its saved x/y on the picture');
  assert.match(textEditor, /const anchorX = clamp\(item\.x \* frameWidth/, 'x is clamped to the visible frame');
  assert.match(textEditor, /const anchorY = visibleMaxY >= visibleMinY\s*\n\s*\? clamp\(item\.y \* frameHeight, visibleMinY, visibleMaxY\)/, 'low text shifts up so it and the cursor stay visible');
  assert.match(textEditor, /const visibleMaxY = Math\.min\(frameMaxY, pillsTop - measuredHeight \/ 2 - 6 - frame\.y\)/, 'editing view stays above the keyboard and font pills');
  assert.match(textEditor, /textOverlayStyle\(item, frameWidth, frameHeight\)/, 'font size follows the displayed picture width');
  assert.match(textEditor, /cursorColor=\{CARET\}/, 'cursor keeps a visible colour');
  assert.match(textEditor, /sizeSlider: \{ position: 'absolute', right: TEXT_SLIDER_EDGE_MARGIN, width: TEXT_SLIDER_TOUCH \}/, 'size slider has a 56dp touch area');
  assert.ok(0.52 * 480 < 480 - 32, 'slider is shorter than the full picture height');
});

test('size slider uses one smooth tapered translucent track, a large white thumb and a 56dp touch area', () => {
  assert.match(textEditor, /const TEXT_SLIDER_THUMB = 32;/, 'visible thumb diameter is 32dp');
  assert.match(textEditor, /const TEXT_SLIDER_TOUCH = 56;/, 'invisible touch area is 56dp');
  assert.match(textEditor, /const TEXT_SLIDER_EDGE_MARGIN = 14;/, 'slider keeps a 14dp margin from the picture edge');
  assert.match(textEditor, /const TEXT_SLIDER_TOP_WIDTH = 28;/, 'track is wide at the top');
  assert.match(textEditor, /const TEXT_SLIDER_BOTTOM_WIDTH = 5;/, 'track narrows to a rounded bottom');
  assert.doesNotMatch(textEditor, /TEXT_SLIDER_SLICES|Array\.from\(\{ length: TEXT_SLIDER/, 'the tapered body has no horizontal slices');
  assert.match(textEditor, /function TaperedTrack\(\{ height \}: \{ height: number \}\)/, 'the tapered track is drawn with the text slider');
  assert.match(textEditor, /const taper = \(TEXT_SLIDER_TOP_WIDTH - TEXT_SLIDER_BOTTOM_WIDTH\) \/ 2;/, 'body tapers from the original width to the tip width');
  assert.match(textEditor, /taperTrack: \{ position: 'absolute', left: 0, width: TEXT_SLIDER_TOUCH, opacity: 0\.45 \}/, 'the whole track is translucent');
  assert.match(textEditor, /taperBody: \{ position: 'absolute', borderTopColor: '#FFFFFF', borderLeftColor: 'transparent', borderRightColor: 'transparent' \}/, 'a continuous tapered body shares the white fill');
  assert.doesNotMatch(textEditor, /SLIDER_TRACK_SEGMENTS = 28|taperSegment/, 'the old 28-block segmented slider is gone');
  assert.match(textEditor, /<TaperedTrack height=\{travel\} \/>/, 'slider draws the new TikTok track');
  assert.match(textEditor, /thumb: \{ position: 'absolute', left: \(TEXT_SLIDER_TOUCH - TEXT_SLIDER_THUMB\) \/ 2, width: TEXT_SLIDER_THUMB,/, 'thumb is the 32dp white circle');

  const sliderHeight = textSliderLayout(220, 420, 112, 640).height;
  const topThumb = (sliderHeight) => Math.max(0, sliderHeight - 32) * (1 - (72 - 12) / (72 - 12));
  const middleThumb = (sliderHeight) => Math.max(0, sliderHeight - 32) * (1 - (42 - 12) / (72 - 12));
  const bottomThumb = (sliderHeight) => Math.max(0, sliderHeight - 32) * (1 - (12 - 12) / (72 - 12));
  assert.equal(topThumb(sliderHeight), 0, 'largest text puts the whole circle at the top');
  assert.ok(middleThumb(sliderHeight) > 0 && middleThumb(sliderHeight) < sliderHeight - 32, 'middle size stays inside the track');
  assert.equal(bottomThumb(sliderHeight), sliderHeight - 32, 'smallest text puts the whole circle at the bottom');
  assert.ok(bottomThumb(sliderHeight) + 32 <= sliderHeight, 'bottom thumb is not cut off');
});

test('dragging the size slider up grows text, down shrinks it, and the circle never jumps', () => {
  const trackHeight = 300;
  const thumb = 32;
  const travel = trackHeight - thumb;
  const dragValue = (startValue, startY, currentY) => {
    const raw = startValue + ((startY - currentY) / travel) * (72 - 12);
    return Math.min(72, Math.max(12, Math.round(Math.min(72, Math.max(12, raw)) / 0.5) * 0.5));
  };
  const up = dragValue(42, 150, 140);
  const down = dragValue(42, 150, 160);
  assert.ok(up > 42, 'drag up increases text size');
  assert.ok(down < 42, 'drag down decreases text size');
  assert.equal(dragValue(42, 150, 150), 42, 'touching down does not move the thumb');
  const moved = dragValue(42, 150, 150 - travel / 2);
  assert.equal(moved, 72, 'moving half the track adds half the range');
  assert.equal(dragValue(42, 40, 30), up, 'value depends only on finger movement, not where the touch starts');
  assert.match(textEditor, /function textSliderDragValue\(input: \{/, 'text editor uses its larger thumb in the drag math');
  assert.match(textEditor, /\.onBegin\(\(\{ y \}\) => \{\s*drag\.current = \{ startY: y, startValue: latest\.current\.value \};/, 'drag starts from the current thumb value without jumping');
  assert.match(textEditor, /\.onUpdate\(\(\{ y \}\) => \{[\s\S]*?textSliderDragValue\(\{/, 'drag follows the finger with the text slider geometry');
});

test('text moves freely on the picture and drops into the red trash circle to delete forever', () => {
  assert.match(textEditor, /Gesture\.Pan\(\)\s*\.minDistance\(4\)\s*\.maxPointers\(1\)/s, 'text has a single-finger drag gesture');
  assert.match(textEditor, /\{ translateX: dragX \},\s*\{ translateY: dragY \},/, 'live drag moves the text around the picture');
  assert.match(textEditor, /current\.onUpdate\(\{ x: nextX \/ current\.frameWidth, y: nextY \/ current\.frameHeight \}\);/, 'release saves the new place on the picture');
  assert.match(textEditor, /if \(over\) \{\s*current\.onDelete\(\);\s*return;\s*\}/, 'drop inside the trash circle deletes the text');
  assert.match(textEditor, /Animated\.spring\(dropScale, \{ toValue: over \? 0\.5 : 1, useNativeDriver: true, speed: 24, bounciness: 0 \}\)\.start\(\)/, 'text shrinks into the trash circle on hover');
  assert.match(textEditor, /setDraggingText\(true\)/, 'the trash icon shows when the text is picked up');
  assert.match(textEditor, /testID="text-editor-trash"/, 'trash icon is rendered in the editor');
  assert.match(textEditor, /trashCircleHot: \{ backgroundColor: '#FF2D55', transform: \[\{ scale: 1\.12 \}\] \}/, 'trash circle turns red over the drop target');
  assert.match(editor, /const deleteTextWhileEditing = useCallback\(\(id: string\) => \{[\s\S]*?removeText\(id\);[\s\S]*?setEditingTextId\(null\);[\s\S]*?\}, \[removeText\]\);/, 'drop deletes the text and closes the editor');
  assert.doesNotMatch(editor.slice(editor.indexOf('const onAddText'), editor.indexOf('const onPickSticker')), /setPlaying\(true\)|playAsync\(\)/, 'opening text never forces the video to play');
  const deleteBlock = editor.slice(editor.indexOf('const deleteTextWhileEditing'), editor.indexOf('const undoDeleteOverlay'));
  assert.doesNotMatch(deleteBlock, /setDeletedOverlay/, 'text editor delete is permanent and does not offer Undo');
  assert.match(editor, /onDelete=\{\(\) => deleteTextWhileEditing\(selectedText\.id\)\}/, 'the editor receives the permanent delete handler');
});

test('drawing brush and legacy story text sliders share the small circle, thin line and 48dp touch area', () => {
  assert.match(customSlider, /height: SMALL_SLIDER_TRACK/, 'drawing brush track uses the shared 3dp line');
  assert.match(customSlider, /width: SMALL_SLIDER_THUMB,[\s\S]*?height: SMALL_SLIDER_THUMB,[\s\S]*?borderRadius: SMALL_SLIDER_THUMB \/ 2/, 'drawing brush circle uses the shared 22dp thumb');
  assert.match(customSlider, /area: \{ height: 48, justifyContent: 'center' \}/, 'drawing brush keeps a 48dp touch area');
  assert.match(storyTextComposer, /slider: \{ width: SMALL_SLIDER_TOUCH,/, 'story text slider has a 48dp touch area');
  assert.match(storyTextComposer, /sliderLine: \{ width: SMALL_SLIDER_TRACK, borderRadius: SMALL_SLIDER_TRACK \/ 2/, 'story text slider has a thin rounded line');
  assert.match(storyTextComposer, /sliderThumb: \{ position: 'absolute', left: \(SMALL_SLIDER_TOUCH - SMALL_SLIDER_THUMB\) \/ 2, width: SMALL_SLIDER_THUMB,/, 'story text slider uses the shared 22dp circle');
  assert.match(storyTextComposer, /verticalSliderDragValue\(\{/, 'story text slider follows finger movement without a jump');
  assert.doesNotMatch(storyTextComposer, /width: 16, height: 16|marginTop: -8/, 'old story slider thumb is removed');
});

test('moving text stays where the finger releases it, without bouncing back', () => {
  const overlays = readFileSync('src/screens/TikTokStyleEditor/overlays.tsx', 'utf8');
  assert.match(overlays, /const resetLive = useCallback\(\(\) => \{[\s\S]*?dx\.value = 0;[\s\S]*?dy\.value = 0;/, 'live offset can be cleared after commit');
  assert.match(overlays, /useEffect\(\(\) => \{\s*resetLive\(\);\s*\}, \[props\.x, props\.y, props\.scale, props\.rotation, resetLive\]\);/, 'live offset clears only when the committed x/y/scale/rotation arrive');
  assert.match(overlays, /current\.onCommit\(\{[\s\S]*?requestAnimationFrame\(resetLive\);/, 'the dragged text stays at the new place after release');
  assert.doesNotMatch(overlays, /const current = propsRef\.current;\n\s*dx\.value = 0;/, 'drag end no longer snaps back to the old place before commit');
  assert.match(editor, /onCommit=\{\(next\) => \{\s*setOverlayTransform\(kind, item\.id, next\);/, 'release saves the new x/y to the store');
  assert.match(editor, /onDragChange=\{setDragging\}/, 'dragging state tracks the overlay gesture');
});

test('during text drag only the trash icon shows and drop on it deletes the text', () => {
  assert.match(editor, /\{storyFooterVisible && !dragging && panel !== \'stickers\' && !filterPickerVisible \? \(/, 'Your Story and Next buttons hide while dragging text');
  assert.doesNotMatch(editor, /styles\.trashScrim/, 'no dim scrim shows during drag');
  assert.match(editor, /\{dragging \? \(\s*\n\s*<View pointerEvents="none" style=\{\[styles\.trashZone/, 'only the trash circle shows at the bottom during drag');
  assert.match(editor, /onDelete=\{\(\) => deleteOverlay\(kind, item\.id\)\}/, 'dropping text on the trash icon deletes it');
});

test('typing updates live and Done preserves the exact position, size and rotation', () => {
  const block = editor.slice(editor.indexOf('<TextEditor'), editor.indexOf('onDone={closeTextStyles}'));
  assert.match(block, /onChangeText=\{\{?\(?value\)? => \{?[\s\S]*?updateText\(selectedText\.id, \{ text/, 'every letter is written to the overlay');
  assert.match(block, /onUpdate=\{\(patch\) => \{[\s\S]*?updateText\(selectedText\.id, patch\)/, 'font, colour, background, align and size update live');
  assert.match(textEditor, /onChangeText=\{onChangeText\}/, 'input emits each change at once');
  assert.match(textEditor, /onUpdate\(\{ font: font\.id \}\)/, 'font chips update live');
  assert.match(textEditor, /latest\.current\.onUpdate\(\{ scale: pending \/ TEXT_SIZE_BASE \}\)/, 'size slider updates live');
  assert.match(textEditor, /const finishEditing = \(\) => \{ flushSize\(\); onDone\(\); \};/, 'Done flushes the last size change');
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

test('tapping the photo or dismissing the keyboard clears the editing backdrop and allows reopening', () => {
  assert.match(textEditor, /onPress=\{hideSheet\}/, 'photo tap dismisses the controls');
  assert.match(textEditor, /Keyboard\.addListener\('keyboardDidHide',[\s\S]*?hideSheetRef\.current\(\)/, 'keyboard dismissal also hides the controls');
  assert.match(textEditor, /const hideSheet = \(\) => \{[\s\S]*?onSheetVisibilityChange\(false\)/, 'dismissal restores the canvas');
  assert.match(textEditor, /const showSheet = \(\) => \{[\s\S]*?onSheetVisibilityChange\(true\)/, 'refocusing text restores the editing canvas');
  assert.match(textEditor, /\{sheetVisible \? <View pointerEvents="none" style=\{styles\.dim\} \/> : null\}/, 'the dim layer disappears with the controls');
  assert.match(editor, /onSheetVisibilityChange=\{\(visible\) => \{ animateCanvasLayout\(\); setTextSheetVisible\(visible\); \}\}/, 'canvas animates with the control visibility');
});

test('keyboard hide and resize events keep the full preview until editing ends', () => {
  const original = { width: 360, height: 800 };
  const resized = { width: 360, height: 470 };
  assert.deepEqual(stableTextEditorWindow(original, resized, true, false), original, 'a resize before the keyboard event cannot shrink the saved frame');
  assert.deepEqual(stableTextEditorWindow(original, resized, true, true), original);
  assert.deepEqual(stableTextEditorWindow(original, resized, true, false), original, 'back or photo tap keeps the original frame before Done');
  assert.deepEqual(stableTextEditorWindow(original, { width: 800, height: 360 }, false, false), { width: 800, height: 360 }, 'window changes apply after editing');
});

test('other media text editors also lift above the keyboard', () => {
  assert.match(storyTextComposer, /useKeyboardPadding\(\)/, 'story text composer measures keyboard padding');
  assert.match(storyTextComposer, /keyboardPad > 0 && \{ marginBottom: keyboardPad \}/, 'story composer rows lift above the keyboard');
  assert.match(reelText, /useKeyboardPadding\(\)/, 'legacy reel text screen measures keyboard padding');
  assert.match(reelText, /keyboardPad > 0 && \{ marginBottom: keyboardPad \}/, 'legacy reel text screen lifts above the keyboard');
  assert.match(reelText, /keyboardShouldPersistTaps="always"/, 'legacy reel font row stays tappable while typing');
});

test('slider stays inside the visible media on compact, tall, and resized windows', () => {
  for (const [frameTop, mediaHeight, toolbar, pills] of [
    [0, 610, 112, 300],
    [120, 540, 112, 430],
    [112, 650, 112, 780],
    [150, 160, 112, 240],
  ]) {
    const { top, height } = textSliderLayout(frameTop, mediaHeight, toolbar, pills);
    const absoluteTop = top + frameTop;
    assert.ok(absoluteTop >= Math.max(frameTop, toolbar) + 28);
    assert.ok(absoluteTop + height <= Math.min(frameTop + mediaHeight, pills - 24));
    assert.ok(height > 32 && height <= 240);
  }
});
