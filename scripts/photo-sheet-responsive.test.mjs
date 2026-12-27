import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { editorRailLayout } from '../src/screens/TikTokStyleEditor/editorRailLayout.ts';
import {
  attachSheetLayout,
  cropRatioRowFitsWidth,
  filterPanelMaxHeight,
  PHOTO_RAIL_COLLAPSED_TOOLS,
  PHOTO_RAIL_EXPANDED_TOOLS,
  PHOTO_RAIL_TOGGLE_HEIGHT,
  photoAdjustSheetHeight,
  stickerPickerSheetLayout,
} from '../src/screens/TikTokStyleEditor/photoSheetLayout.ts';

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const sticker = fs.readFileSync('src/screens/TikTokStyleEditor/stickerPicker.tsx', 'utf8');
const crop = fs.readFileSync('src/screens/TikTokStyleEditor/photoCrop.tsx', 'utf8');
const adjust = fs.readFileSync('src/screens/TikTokStyleEditor/TimelineAdjustSheet.tsx', 'utf8');
const online = fs.readFileSync('src/screens/TikTokStyleEditor/OnlineFiltersPanel.tsx', 'utf8');

test('collapsed photo rail reserves the chevron and the expanded rail scrolls on short phones', () => {
  const collapsed = editorRailLayout(568, 20, 12, 180, PHOTO_RAIL_COLLAPSED_TOOLS, PHOTO_RAIL_TOGGLE_HEIGHT);
  const expanded = editorRailLayout(568, 20, 12, 180, PHOTO_RAIL_EXPANDED_TOOLS, PHOTO_RAIL_TOGGLE_HEIGHT);
  assert.ok(collapsed.height > PHOTO_RAIL_TOGGLE_HEIGHT, 'rail keeps room for the pinned chevron');
  assert.equal(collapsed.scrollEnabled, true, 'short screen scrolls the collapsed tools');
  assert.equal(expanded.scrollEnabled, true, 'expanded tools scroll on a short screen');
  assert.ok(collapsed.height <= 568 - (20 + 64) - 180, 'rail stays between header and dock');

  const typical = editorRailLayout(640, 24, 16, 190, PHOTO_RAIL_COLLAPSED_TOOLS, PHOTO_RAIL_TOGGLE_HEIGHT);
  assert.ok(typical.height >= 0 && typical.height <= 640, 'typical phone keeps a positive rail height');
});

test('photo rail chevron stays outside the scrolling tool list', () => {
  const start = editor.indexOf('<ScrollView style={[styles.rightToolsScroll');
  const end = editor.indexOf('</ScrollView>', start);
  const scrollContent = editor.slice(start, end);
  assert.doesNotMatch(scrollContent, /Show fewer photo tools/, 'chevron is not inside the scrolling list');
  const after = editor.slice(end, end + 700);
  assert.match(after, /clip\.type === 'photo' \? \([\s\S]*?Show fewer photo tools/);
  assert.match(editor, /PHOTO_RAIL_EXPANDED_TOOLS/);
  assert.match(editor, /PHOTO_RAIL_TOGGLE_HEIGHT/);
});

test('attach sheet stays below the top tabs and scrolls above the keyboard', () => {
  for (const height of [568, 640, 740, 932]) {
    const keyboardLift = 240;
    const layout = attachSheetLayout(height, keyboardLift, 20, 12, true);
    assert.equal(layout.paddingBottom, 12, 'keyboard hides the safe-area gap');
    assert.ok(layout.maxHeight <= height - keyboardLift - 76, 'sheet never reaches the top tabs');
    assert.ok(layout.maxHeight >= 180, 'sheet keeps a useful height');
  }
  const closed = attachSheetLayout(740, 0, 24, 34, false);
  assert.equal(closed.paddingBottom, 50, 'closed sheet keeps the bottom safe area');
  assert.ok(closed.maxHeight > 0);
  assert.match(editor, /attachLayout\.maxHeight/);
  assert.match(editor, /attachLayout\.paddingBottom/);
  assert.match(editor, /styles\.attachSheetBody[\s\S]*?keyboardShouldPersistTaps="handled"/);
  const mention = editor.slice(editor.indexOf('drawerTab === \'mention\''), editor.indexOf('drawerTab === \'poll\''));
  assert.doesNotMatch(mention, /<ScrollView/, 'mention list scrolls with the sheet');
  assert.doesNotMatch(mention, /screenHeight \* 0\.4/);
});

test('filter search keeps the panel open and fits above the keyboard', () => {
  assert.doesNotMatch(editor, /filterPickerVisible = panel === 'filters'[^;]*keyboardHeight === 0/);
  assert.match(editor, /filterPanelMaxHeight\(screenHeight, keyboardLift, insetTop\)/);
  assert.match(editor, /maxHeight: filterPanelCap/);
  assert.match(editor, /compact=\{keyboardOpen\}/);
  assert.match(editor, /\{keyboardOpen \? null : \([\s\S]*?styles\.filterStrengthRow/);
  assert.match(online, /\{compact \? null : \(/);
  for (const height of [568, 640, 932]) {
    const cap = filterPanelMaxHeight(height, 240, 20);
    assert.ok(cap > 0 && cap <= height - 240 - 20, 'panel cap stays above the keyboard and below the status bar');
  }
});

test('sticker picker tabs scroll sideways and the sheet gives room to the keyboard', () => {
  assert.match(sticker, /<ScrollView horizontal[^>]*styles\.iconRowScroll[^>]*styles\.iconRow/);
  assert.doesNotMatch(sticker, /<View style=\{styles\.iconRow\}>/);
  assert.match(sticker, /useKeyboardHeight\(\)/);
  assert.match(sticker, /stickerPickerSheetLayout\(insets\.top, insets\.bottom, keyboardHeight > 0\)/);
  const open = stickerPickerSheetLayout(20, 12, true);
  const closed = stickerPickerSheetLayout(20, 12, false);
  assert.ok(open.stripHeight < closed.stripHeight, 'keyboard shrinks the dismiss strip');
  assert.equal(open.bottomPadding, 8);
  assert.equal(closed.stripHeight, 76);
  assert.equal(closed.bottomPadding, 20);
});

test('crop ratios, adjust sheet and remaining photo sheets fit small screens', () => {
  assert.equal(cropRatioRowFitsWidth(320), false, '320px phones scroll the ratio row instead of clipping it');
  assert.equal(cropRatioRowFitsWidth(360), false, 'seven crop ratios scroll on 360px phones');
  assert.equal(cropRatioRowFitsWidth(430), true, 'seven crop ratios fit a standard 430px phone');
  assert.match(crop, /<ScrollView horizontal[^>]*styles\.ratioScroll[^>]*styles\.ratioRow/);
  assert.match(adjust, /photoAdjustSheetHeight\(height, insets\.top, photoMode\)/);
  for (const height of [480, 568, 640, 932]) {
    const sheet = photoAdjustSheetHeight(height, 20, true);
    assert.ok(sheet >= 220 && sheet <= height - 20 - 72, `adjust sheet fits ${height}px screen`);
  }
  assert.match(editor, /<EditorPhotoCrop clip=\{clip\}/);
  assert.match(editor, /<PhotoRetouchSheet/);
  assert.match(editor, /<TimelineAdjustSheet/);
  assert.match(editor, /<EditorStickerPicker/);
  assert.match(editor, /<TextEditor/);
  assert.match(editor, /renderEffectsPicker\(\)/);
  assert.match(editor, /<TemplateSelector/);
  assert.match(editor, /label="Settings"/);
});
