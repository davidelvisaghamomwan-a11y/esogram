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
const { computeTextEditorLayout, fitMediaFrame, placeMediaFrame, TEXT_EDITOR_ROWS_HEIGHT, TEXT_EDITOR_TOOLBAR_HEIGHT } = await import('../src/screens/TikTokStyleEditor/textEditorLayout.ts');
const {
  SMALL_SLIDER_EDGE_MARGIN,
  SMALL_SLIDER_THUMB,
  SMALL_SLIDER_TOUCH,
  SMALL_SLIDER_TRACK,
  verticalSliderDragValue,
  verticalSliderThumbTop,
} = await import('../lib/sliderGeometry.ts');

test('text editor overlay is transparent with only a light dim over the media', () => {
  assert.match(textEditor, /root: \{ \.\.\.StyleSheet\.absoluteFillObject, zIndex: 20, backgroundColor: 'transparent' \}/, 'overlay root is transparent');
  assert.doesNotMatch(textEditor, /root: \{[^}]*backgroundColor: '#000000'/, 'no black page behind the editor');
  assert.match(textEditor, /dim: \{ \.\.\.StyleSheet\.absoluteFillObject, backgroundColor: 'rgba\(0,0,0,0\.22\)' \}/, 'media is dimmed slightly, never hidden');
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
  assert.match(editor, /const stillUri = clip\.type === 'photo' \? clip\.uri : thumbnails\[clip\.uri\];/, 'text editing keeps the real picture or video frame visible under the transparent editor');
  assert.match(editor, /<Image source=\{\{ uri: stillUri \}\} style=\{StyleSheet\.absoluteFill\} contentFit="cover" cachePolicy="memory-disk" \/>/, 'the still fills the resized media frame above the keyboard');
  assert.match(editor, /rowsHeight: textPanel === 'color' \? TEXT_EDITOR_ROWS_HEIGHT : TEXT_EDITOR_ROW_HEIGHT,/, 'the stage grows when only the font row is shown');
});

test('font row shows by default and colour circles appear only after tapping the rainbow icon', () => {
  assert.match(textEditor, /testID="text-font-row"/, 'font row stays mounted');
  assert.match(textEditor, /\{panel === 'color' \? \(\s*<View style=\{styles\.styleRow\} testID="text-color-row">/, 'colour row is hidden by default and only appears in the colour panel');
  assert.match(textEditor, /const toggleColor = \(\) => \{\s*onPanelChange\(panel === 'color' \? 'font' : 'color'\);\s*keepTyping\(\);\s*\};/, 'the rainbow button toggles colours open and closed');
  assert.match(textEditor, /onPress=\{toggleColor\}/, 'rainbow toolbar button uses the toggle');
  assert.match(textEditor, /const openFont = \(\) => \{\s*onPanelChange\('font'\);/, 'the A font button hides colours');
  assert.match(textEditor, /onPress=\{\(\) => \{ onPanelChange\('font'\); onUpdate\(\{ font: font\.id \}\); keepTyping\(\); \}\}/, 'tapping a font hides colours and keeps typing');
  assert.match(textEditor, /const availableFonts = EDITOR_TEXT_FONTS\.flatMap\(\(font\) => \('asset' in font \? \[font\] : \[\]\)\);/, 'only real fonts Classic, Elegance, Neon, Retro and others are shown');
  assert.ok(!textEditor.includes('TODO-VERIFY'), 'placeholder fonts are not rendered');
  assert.match(textEditor, /height: panel === 'color' \? TEXT_EDITOR_ROW_HEIGHT \* 2 : TEXT_EDITOR_ROW_HEIGHT,/, 'colour row adds one row height; default uses only the font row');
  assert.match(textEditor, /onPress=\{\(\) => \{ onUpdate\(\{ color \}\); keepTyping\(\); \}\}/, 'colour taps apply and keep typing');
  assert.match(editor, /setTextPanel\('font'\);/, 'closing or starting an edit always resets the colour row hidden');
});

test('typed text stays on the picture and the cursor stays inside the visible frame', () => {
  assert.match(textEditor, /frameBox: \{ position: 'absolute' \}/, 'editable layer covers the resized media');
  assert.match(textEditor, /left: anchorX,\s*\n\s*top: anchorY,/, 'text is anchored at its saved x/y on the picture');
  assert.match(textEditor, /const anchorX = clamp\(item\.x \* frameWidth/, 'x is clamped to the visible frame');
  assert.match(textEditor, /const anchorY = clamp\(item\.y \* frameHeight/, 'low text shifts up so it and the cursor stay visible');
  assert.match(textEditor, /textOverlayStyle\(item, frameWidth, frameHeight\)/, 'font size follows the displayed picture width');
  assert.match(textEditor, /cursorColor=\{CARET\}/, 'cursor keeps a visible colour');
  assert.match(textEditor, /sizeSlider: \{ position: 'absolute', width: SMALL_SLIDER_TOUCH \}/, 'size slider has a 48dp touch area');
  assert.match(textEditor, /sliderLeft = frame\.x \+ frameWidth - SMALL_SLIDER_TOUCH - SMALL_SLIDER_EDGE_MARGIN/, 'slider sits inside the picture right edge with a margin');
  assert.match(textEditor, /sliderHeight = Math\.max\(0, frameHeight - SMALL_SLIDER_EDGE_MARGIN \* 2\)/, 'slider fits inside the picture height');
});

test('size slider uses the TikTok thick tapered grey track, small white circle and 48dp touch area', () => {
  assert.equal(SMALL_SLIDER_THUMB, 22, 'visible circle diameter is 22dp');
  assert.equal(SMALL_SLIDER_TOUCH, 48, 'invisible touch area is 48dp');
  assert.equal(SMALL_SLIDER_EDGE_MARGIN, 6, 'slider keeps a margin from the picture edge');
  assert.match(textEditor, /const SLIDER_TRACK_TOP_WIDTH = 24;/, 'track is wide at the top');
  assert.match(textEditor, /const SLIDER_TRACK_BOTTOM_WIDTH = 6;/, 'track narrows to a teardrop bottom');
  assert.match(textEditor, /function TaperedTrack\(\{ height \}: \{ height: number \}\)/, 'the tapered track is drawn with the text slider');
  assert.match(textEditor, /const width = SLIDER_TRACK_TOP_WIDTH \+ \(SLIDER_TRACK_BOTTOM_WIDTH - SLIDER_TRACK_TOP_WIDTH\) \* share;/, 'track segments taper from wide top to narrow bottom');
  assert.match(textEditor, /taperSegment: \{ position: 'absolute', backgroundColor: 'rgba\(255,255,255,0\.42\)' \}/, 'track is thick translucent grey');
  assert.doesNotMatch(textEditor, /backgroundColor: '#FFFFFF' \}[\s\S]{0,80}track/, 'thin white line track is gone');
  assert.match(textEditor, /<TaperedTrack height=\{travel\} \/>/, 'slider draws the new TikTok track');
  assert.match(textEditor, /thumb: \{ position: 'absolute', left: \(SMALL_SLIDER_TOUCH - SMALL_SLIDER_THUMB\) \/ 2, width: SMALL_SLIDER_THUMB,/, 'thumb is the shared 22dp white circle');

  const frame = { x: 20, y: 220, width: 320, height: 420 };
  const sliderLeft = frame.x + frame.width - SMALL_SLIDER_TOUCH - SMALL_SLIDER_EDGE_MARGIN;
  const sliderHeight = frame.height - SMALL_SLIDER_EDGE_MARGIN * 2;
  assert.ok(sliderLeft >= frame.x, 'touch area stays inside the picture on the left');
  assert.equal(sliderLeft + SMALL_SLIDER_TOUCH, frame.x + frame.width - SMALL_SLIDER_EDGE_MARGIN, 'touch area ends just inside the picture right edge');
  assert.ok(sliderHeight + SMALL_SLIDER_EDGE_MARGIN * 2 === frame.height, 'slider touch area fits inside the picture height');
  const circleRight = sliderLeft + SMALL_SLIDER_TOUCH / 2 + SMALL_SLIDER_THUMB / 2;
  assert.ok(circleRight <= frame.x + frame.width - SMALL_SLIDER_EDGE_MARGIN, 'whole circle stays inside the picture and is not sliced');
  const topThumb = verticalSliderThumbTop(sliderHeight, 72, 12, 72);
  const middleThumb = verticalSliderThumbTop(sliderHeight, 42, 12, 72);
  const bottomThumb = verticalSliderThumbTop(sliderHeight, 12, 12, 72);
  assert.equal(topThumb, 0, 'largest text puts the whole circle at the top');
  assert.ok(middleThumb > 0 && middleThumb < sliderHeight - SMALL_SLIDER_THUMB, 'middle size stays inside the track');
  assert.equal(bottomThumb, sliderHeight - SMALL_SLIDER_THUMB, 'smallest text puts the whole circle at the bottom');
  assert.ok(bottomThumb + SMALL_SLIDER_THUMB <= sliderHeight, 'bottom thumb is not cut off');
});

test('dragging the size slider up grows text, down shrinks it, and the circle never jumps', () => {
  const trackHeight = 300;
  const travel = trackHeight - SMALL_SLIDER_THUMB;
  const up = verticalSliderDragValue({ startValue: 42, startY: 150, currentY: 140, trackHeight, min: 12, max: 72, step: 0.5 });
  const down = verticalSliderDragValue({ startValue: 42, startY: 150, currentY: 160, trackHeight, min: 12, max: 72, step: 0.5 });
  assert.ok(up > 42, 'drag up increases text size');
  assert.ok(down < 42, 'drag down decreases text size');
  assert.equal(verticalSliderDragValue({ startValue: 42, startY: 150, currentY: 150, trackHeight, min: 12, max: 72, step: 0.5 }), 42, 'touching down does not move the thumb');
  const moved = verticalSliderDragValue({ startValue: 42, startY: 150, currentY: 150 - travel / 2, trackHeight, min: 12, max: 72, step: 0.5 });
  assert.equal(moved, 72, 'moving half the track adds half the range');
  assert.equal(verticalSliderDragValue({ startValue: 42, startY: 40, currentY: 30, trackHeight, min: 12, max: 72, step: 0.5 }), up, 'value depends only on finger movement, not where the touch starts');
  assert.match(textEditor, /\.onBegin\(\(\{ y \}\) => \{\s*drag\.current = \{ startY: y, startValue: latest\.current\.value \};/, 'drag starts from the current thumb value without jumping');
  assert.match(textEditor, /\.onUpdate\(\(\{ y \}\) => \{[\s\S]*?verticalSliderDragValue\(\{/, 'drag follows the finger with the shared geometry');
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
