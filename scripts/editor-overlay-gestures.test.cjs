const assert = require('node:assert/strict');
const fs = require('node:fs');

const overlays = fs.readFileSync('src/screens/TikTokStyleEditor/overlays.tsx', 'utf8');
const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const store = fs.readFileSync('src/store/editorStore.ts', 'utf8');
const types = fs.readFileSync('src/types/create.ts', 'utf8');

function block(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.ok(from >= 0 && to > from, `Missing block: ${start}`);
  return source.slice(from, to);
}

/* Shared overlay geometry: relative position, relative size, sharp text. */
assert.match(overlays, /export const MIN_OVERLAY_SCALE = 0\.3;/);
assert.match(overlays, /export const MAX_OVERLAY_SCALE = 4;/);
assert.match(overlays, /export function overlayUnit\(frameWidth\?: number\): number \{[\s\S]*?width \/ OVERLAY_BASE_WIDTH/);
assert.match(overlays, /const size = unit \* clampOverlayScale\(item\.scale \?\? 1\);/);
assert.match(overlays, /fontSize: TEXT_BASE_SIZE \* size/);
assert.match(overlays, /fontSize: EMOJI_BASE_SIZE \* size/);
assert.ok(!overlays.includes('translateX: -60'), 'no fixed -60 px centring offset');
assert.ok(!overlays.includes('translateY: -30'), 'no fixed -30 px centring offset');

const placement = block(overlays, 'export function OverlayPlacement(', 'export function TextOverlayNode');
assert.match(placement, /\{ translateX: '-50%' \}/, 'static placement centres by half its own width');
assert.match(placement, /\{ translateY: '-50%' \}/, 'static placement centres by half its own height');
assert.match(placement, /left: `\$\{x \* 100\}%`/, 'static placement uses a relative x');
assert.match(placement, /top: `\$\{y \* 100\}%`/, 'static placement uses a relative y');
assert.match(placement, /rotate: `\$\{rotation\}rad`/, 'static placement keeps rotation in radians');

const liveStyle = block(overlays, 'const live = useAnimatedStyle', 'const anchorLeft');
assert.match(liveStyle, /\{ translateX: '-50%' \}/);
assert.match(liveStyle, /\{ translateY: '-50%' \}/);
assert.match(liveStyle, /\{ translateX: dx\.value \}/, 'live drag moves in screen pixels');
assert.match(liveStyle, /\{ translateY: dy\.value \}/);
assert.match(liveStyle, /\{ scale: pinch\.value \}/, 'live pinch scales around the centre');
assert.match(liveStyle, /\{ rotate: `\$\{baseRotation \+ twist\.value\}rad` \}/, 'live twist adds to the committed rotation');

/* Every sticker kind draws; GIF URLs draw an image, other kinds draw a readable card. */
for (const kind of ['GIF', 'Poll', 'Location', 'Mention', 'Hashtag', 'Music', 'Timer', 'Question', 'Emoji']) {
  assert.ok(overlays.includes(`${kind}:`), `${kind} sticker has a look`);
}
assert.match(overlays, /source=\{\{ uri: gifUri \}\}/, 'GIF stickers can draw an image URL');
assert.match(overlays, /const label = \(item\.label \?\? ''\)\.trim\(\) \|\| item\.kind;/, 'mention, location and other stickers show their label');

/* Gesture composition: 1-finger move, 2-finger resize/twist, tap select, trash delete, X delete. */
const gestures = block(overlays, 'const gesture = useMemo', '// Live movement');
assert.match(gestures, /Gesture\.Pan\(\)/);
assert.match(gestures, /\.minDistance\(3\)/, 'drag starts after a small touch slop');
assert.match(gestures, /\.maxPointers\(1\)/, 'drag uses one finger so pinch and twist stay separate');
assert.match(gestures, /panStartX\.value = event\.translationX;/, 'drag remembers the activation point');
assert.match(gestures, /dx\.value = event\.translationX - panStartX\.value;/, 'drag follows the finger without a startup jump');
assert.match(gestures, /Gesture\.Pinch\(\)/);
assert.match(gestures, /const minFactor = MIN_OVERLAY_SCALE \/ baseScale;/);
assert.match(gestures, /const maxFactor = MAX_OVERLAY_SCALE \/ baseScale;/);
assert.match(gestures, /pinch\.value = Math\.min\(maxFactor, Math\.max\(minFactor, event\.scale\)\);/, 'pinch stays inside the min and max size');
assert.match(gestures, /Gesture\.Rotation\(\)/);
assert.match(gestures, /twist\.value = event\.rotation;/);
assert.match(gestures, /Gesture\.Tap\(\)/);
assert.match(gestures, /\.maxDistance\(12\)/);
assert.match(gestures, /if \(success && !panStarted\.value && !multiTouch\.value\)/, 'a drag or two-finger gesture never fires the tap action');
assert.match(gestures, /Gesture\.Simultaneous\(pan, pinchGesture, rotation, tap\)/);
assert.match(gestures, /if \(gestureActiveShared\) gestureActiveShared\.value = true;/, 'overlay gestures mark the shared guard for parent zoom gestures');
assert.match(overlays, /const moved = Math\.abs\(tx\) > 0\.01 \|\| Math\.abs\(ty\) > 0\.01;/);
assert.match(overlays, /if \(moved && isOverTrash\(fx, fy, window\.width, window\.height\)\) \{[\s\S]*?current\.onDelete\?\.\(\);/, 'releasing over the trash deletes the overlay');
assert.match(overlays, /if \(over !== hover\.value\) \{[\s\S]*?runOnJS\(setTrashHoverJS\)\(over\);/, 'trash hover is reported while dragging');
assert.match(overlays, /scale: clampOverlayScale\(\(current\.scale \?\? 1\) \* pinchFactor\),/, 'pinch commits a clamped scale');
assert.match(overlays, /rotation: \(current\.rotation \?\? 0\) \+ twistDelta,/, 'twist commits added rotation');
assert.match(overlays, /x: current\.x \+ tx \/ unitWidth,/, 'x commits as a share of the frame width');
assert.match(overlays, /y: current\.y \+ ty \/ unitHeight,/, 'y commits as a share of the frame height');
assert.match(overlays, /accessibilityLabel="Delete selected overlay"/, 'selected overlays show a small delete button');
assert.match(overlays, /onPress=\{\(\) => propsRef\.current\.onDeletePress\?\.\(\)\}/, 'the small delete button removes the selected overlay');
assert.match(overlays, /const showDeleteX =[\s\S]*?props\.selected && !disabled && !draggingNow/, 'the delete button shows only on a selected, idle overlay');

/* One editor for story, reel and photo posts: same shared overlay layer in preview and exports. */
assert.match(editor, /const CAPTURE_WIDTH = 1080;/, 'video overlay layers are drawn at export width for sharp text');
assert.match(editor, /const CAPTURE_HEIGHT = 1920;/);

const staticFrame = block(editor, 'function StaticFrame(', 'function formatVoiceTime');
assert.match(staticFrame, /overlayDrawOrder\(texts, stickers\)/, 'photo export uses the shared text/sticker draw order');
assert.match(staticFrame, /<TextOverlayNode item=\{row\.item\} frameWidth=\{width\} \/>/, 'photo export scales text by frame width');
assert.match(staticFrame, /<StickerOverlayNode item=\{row\.item\} frameWidth=\{width\} \/>/, 'photo export scales stickers by frame width');
assert.ok(!staticFrame.includes('scale={item.scale}'), 'committed scale is not applied twice by a transform');

const captureEditedPhoto = block(editor, 'const captureEditedPhoto = useCallback', 'const exportEditedVideo = useCallback');
assert.match(captureEditedPhoto, /width=\{outWidth\}[\s\S]*?height=\{outHeight\}/, 'photo slides are laid out at export size');
assert.match(captureEditedPhoto, /capturePhoto\([\s\S]*?outWidth,\s*outHeight,\s*outWidth,\s*outHeight\s*\)/, 'photo capture renders and captures at export size');

const exportFn = block(editor, 'const exportEditedVideo = useCallback', 'const post = useCallback');
assert.match(exportFn, /overlayDrawOrder\(textLayers, stickerLayers\)/, 'video export uses the same z order as the preview');
assert.match(exportFn, /<OverlayPlacement x=\{row\.item\.x\} y=\{row\.item\.y\} rotation=\{row\.item\.rotation\}>/, 'video overlays use relative placement');
assert.match(exportFn, /<TextOverlayNode item=\{row\.item\} frameWidth=\{capW\} \/>/, 'video export renders text at capture width');
assert.match(exportFn, /<StickerOverlayNode item=\{row\.item\} frameWidth=\{capW\} \/>/, 'video export renders stickers at capture width');

const liveLayers = block(editor, 'const overlayLayers = (frameWidth: number, frameHeight: number) =>', 'return (\n    <View style={styles.screen}>');
assert.ok(!liveLayers.includes('storyMode'), 'story, reel and photo modes share the same overlay layer');
assert.match(liveLayers, /overlayDrawOrder\(visibleTexts, visibleStickers\)/, 'live overlays share one z order across texts and stickers');
assert.match(liveLayers, /<TextOverlayNode item=\{row\.item\} selected=\{isSelected\} frameWidth=\{frameWidth\} \/>/);
assert.match(liveLayers, /<StickerOverlayNode item=\{row\.item\} selected=\{isSelected\} frameWidth=\{frameWidth\} \/>/);
assert.ok(!liveLayers.includes('pauseVideo'), 'moving or resizing an overlay never pauses the video');
for (const prop of ['onSelect', 'onActivate', 'onCommit', 'onDelete', 'onDeletePress', 'onDragChange', 'onTrashHoverChange', 'onGestureChange']) {
  assert.ok(liveLayers.includes(`${prop}=`), `overlay is wired to ${prop}`);
}
assert.match(liveLayers, /setOverlayTransform\(row\.kind, item\.id, next\);[\s\S]*?bringOverlayToFront\(row\.kind, item\.id\);/, 'a finished drag raises the overlay without reordering during the gesture');
assert.ok(!block(editor, 'const activateOverlay = useCallback', '// Draws one video overlay').includes('bringOverlayToFront'), 'drag start does not reorder views mid-gesture');

/* Selection, text editing, delete, undo, trash UI, scroll lock. */
const selectOverlay = block(editor, 'const selectOverlay = useCallback', 'const activateOverlay = useCallback');
assert.match(selectOverlay, /bringOverlayToFront\(kind, id\);/, 'a tap raises the overlay to the front');
assert.match(selectOverlay, /if \(selection && selection\.kind === 'text' && selection\.id === id\) setTextEditing\(true\);/, 'tapping a selected text reopens the text editor');
assert.match(selectOverlay, /if \(kind === 'sticker'\) \{[\s\S]*?return;/, 'tapping a sticker only selects it; a second tap is harmless');

const deleteOverlay = block(editor, 'const deleteOverlay = useCallback', 'const undoDeleteOverlay = useCallback');
assert.match(deleteOverlay, /removeText\(id\);[\s\S]*?setDeletedOverlay\(\{ kind: 'text', item, index \}\);/);
assert.match(deleteOverlay, /removeSticker\(id\);[\s\S]*?setDeletedOverlay\(\{ kind: 'sticker', item, index \}\);/);
assert.match(deleteOverlay, /lightHaptic\(\);/, 'deleting an overlay gives haptic feedback');
assert.match(deleteOverlay, /deleteToastTimer\.current = setTimeout\(/, 'the undo toast closes by itself');

const undo = block(editor, 'const undoDeleteOverlay = useCallback', 'const removeSelected = useCallback');
assert.match(undo, /restoreOverlay\(deletedOverlay\.kind, deletedOverlay\.item, deletedOverlay\.index\);/, 'Undo puts the overlay back');
assert.match(undo, /setSelection\(\{ kind: deletedOverlay\.kind, id: deletedOverlay\.item\.id \}\);/, 'Undo selects the restored overlay');

const trash = block(editor, '{/* Trash target, bottom centre', '/** A solid white bottom sheet');
assert.match(trash, /trashHover && styles\.trashTargetActive/, 'the trash target turns active on hover');
assert.match(trash, /trashHover \? 'Release to delete' : 'Drop to delete'/, 'the trash label changes on hover');
assert.match(editor, /trashTargetActive: \{[^}]*backgroundColor: colors\.danger[^}]*transform: \[\{ scale: 1\.18 \}\]/, 'the hovered trash target turns red and grows');
assert.match(editor, /\{deletedOverlay && !dragging[\s\S]*?undoDeleteOverlay[\s\S]*?>Undo<\/Text>/, 'an Undo toast appears after delete');

assert.match(editor, /scrollEnabled=\{!photoPinching && !dragging && !overlayGesture && !drawing && !busy && clips\.length > 1\}/, 'photo paging is locked during overlay drag, resize and rotate');
assert.equal((editor.match(/if \(meta\.busy \|\| meta\.drawing \|\| overlayGestureActive\.value\) return;/g) || []).length, 2, 'photo pinch and pan ignore touches that belong to an overlay');
assert.equal((editor.match(/if \(!meta\.video \|\| !meta\.editStep \|\| meta\.busy \|\| meta\.drawing \|\| overlayGestureActive\.value\) return;/g) || []).length, 2, 'video pinch and pan ignore touches that belong to an overlay');
assert.match(editor, /const visibleTexts = texts\.filter\(\(item\) => isVisible\(item\) \|\| selection\?\.id === item\.id\);/, 'the selected overlay stays visible while the video keeps playing');

/* Store: draw order across texts and stickers, plus undo restore. */
assert.match(types, /\/\*\* Draw order across texts and stickers\. Higher draws on top\. Optional so older drafts still load\. \*\/\s*z\?: number;/, 'overlay items store an optional z');
assert.match(store, /function topOverlayZ\(texts: TextOverlay\[\], stickers: StickerOverlay\[\]\): number/);
assert.equal((store.match(/z: topOverlayZ\(state\.texts, state\.stickers\) \+ 1/g) || []).length, 2, 'new texts and stickers start on top');
const bringFront = block(store, 'bringOverlayToFront: (kind, id) => {', 'restoreOverlay: (kind, item, index) => {');
assert.match(bringFront, /const z = maxZ \+ 1;/, 'raising an overlay gives it a higher z');
assert.match(bringFront, /item\.id === id \? \{ \.\.\.item, z \} : item/, 'raising keeps list order stable so views never move mid-gesture');
assert.ok(!bringFront.includes('splice('), 'raising an overlay does not reorder arrays');
const restore = block(store, 'restoreOverlay: (kind, item, index) => {', 'setOverlay: (overlay)');
assert.match(restore, /texts\.splice\(at, 0, item as TextOverlay\);/, 'undo restores a text at its old index');
assert.match(restore, /stickers\.splice\(at, 0, item as StickerOverlay\);/, 'undo restores a sticker at its old index');
