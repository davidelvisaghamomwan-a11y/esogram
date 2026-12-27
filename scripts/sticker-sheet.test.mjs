import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const picker = readFileSync('src/screens/TikTokStyleEditor/stickerPicker.tsx', 'utf8');
const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const overlays = readFileSync('src/screens/TikTokStyleEditor/overlays.tsx', 'utf8');

test('sticker sheet is dark and full height without old header, text tabs or share dock', () => {
  assert.match(picker, /backgroundColor: '#111112'/, 'dark sheet background');
  assert.match(picker, /overlay: \{ \.\.\.StyleSheet\.absoluteFillObject/, 'sheet overlay covers the screen');
  assert.ok(!picker.includes('styles.title'), 'Stickers title is gone');
  assert.ok(!picker.includes('>Done<'), 'Done button is gone');
  assert.ok(!picker.includes('const TABS'), 'text tab row is gone');
  assert.match(editor, /storyFooterVisible && !dragging && panel !== 'stickers'/, 'share dock is hidden while the sheet is open');
  assert.match(editor, /!soundOpen && panel !== 'stickers'/, 'top bar is hidden while the sheet is open');
});

test('top icon row and pills keep the TikTok order and use the existing icon library', () => {
  const row = picker.slice(picker.indexOf('style={styles.iconRowScroll}'), picker.indexOf('<View style={styles.pillRow}>'));
  const labels = ['Search stickers', 'Favorite stickers', 'Stickers', 'Art stickers', 'Emoji stickers', 'Seasonal stickers', 'Sparkle stickers'];
  let last = -1;
  for (const label of labels) {
    const at = row.indexOf(label);
    assert.ok(at > last, `${label} is in the top icon row in order`);
    last = at;
  }
  assert.match(picker, /MaterialCommunityIcons name="sticker-emoji"/, 'sticker icon is selected in the dark pill');
  assert.match(picker, /styles\.iconButtonSelected/, 'selected pill style exists');
  assert.match(picker, />GIF</, 'GIF pill');
  assert.match(picker, />Magnifier</, 'Magnifier pill');
});

test('grid has 4 columns, real time/date, Upload and real sources', () => {
  assert.match(picker, /tileSize = Math\.floor\(\(screenWidth - 20 - 18\) \/ 4\)/, 'four column tile size');
  assert.match(picker, /String\(date\.getHours\(\)\)/, 'live current hour');
  assert.match(picker, /String\(date\.getDate\(\)\)/, 'live current date');
  assert.ok(!picker.includes('10:07') && !picker.includes('Dec 15'), 'no hardcoded time or date');
  assert.match(picker, /accessibilityLabel="Upload a sticker"/, 'Upload tile');
  assert.match(picker, /trendingStickers\(24\)/, 'real GIPHY stickers are loaded');
  assert.match(picker, /trending\(24\)/, 'real GIPHY GIFs are loaded');
  assert.match(picker, /searchGifs\(term, !gifMode\)/, 'GIPHY search works');
  assert.match(picker, /launchImageLibraryAsync/, 'Upload opens the image picker');
  assert.match(picker, /onLongPress=\{\(\) => onFavorite/, 'long-press keeps favorites working');
});

test('tapping GIF, image upload or emoji adds and closes through the existing layer', () => {
  const add = editor.slice(editor.indexOf('const onPickSticker = useCallback'), editor.indexOf('const closeStickerPicker = useCallback'));
  assert.match(add, /const kind: StickerKind = stickerKind \?\? 'Emoji';[\s\S]*?const id = addSticker\(kind, label, emoji\);/, 'existing sticker add stays');
  assert.match(add, /if \(isImageStickerValue\(emoji\)\) updateSticker\(id, \{ kind: 'GIF',/, 'GIF and upload images use the image sticker kind');
  assert.ok(overlays.includes('file:\\/\\/') && overlays.includes('content:\\/\\/') && overlays.includes('data:image\\/'), 'uploaded local images render in the shared overlay');
});
