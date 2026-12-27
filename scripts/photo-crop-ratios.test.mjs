/**
 * Crop ratio tests. They run the real ratio table and check that the crop
 * screen, editor preview/export map and draft type all know 4:5 and 16:9.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

const read = (path) => fs.readFileSync(path, 'utf8');
const transpile = (source) => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', 'require', transpile(read('src/screens/TikTokStyleEditor/photoCropRatios.ts')))(mod, mod.exports, () => { throw new Error('no imports'); });
const g = mod.exports;
const crop = read('src/screens/TikTokStyleEditor/photoCrop.tsx');
const layout = read('src/screens/TikTokStyleEditor/photoSheetLayout.ts');
const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
const draft = read('src/screens/TikTokStyleEditor/editorDraft.ts');

test('crop row has the mockup ratios and keeps the existing shapes', () => {
  assert.deepEqual(g.CROP_RATIO_OPTIONS.map((item) => item.id), [
    'original', 'freeform', '3:4', '1:1', '4:5', '9:16', '16:9',
  ]);
  assert.equal(g.RATIO_VALUES['4:5'], 4 / 5);
  assert.equal(g.RATIO_VALUES['16:9'], 16 / 9);
  assert.equal(g.RATIO_VALUES['3:4'], 3 / 4);
  assert.equal(g.RATIO_VALUES['9:16'], 9 / 16);
});

test('a 90 degree turn swaps portrait and landscape ratios', () => {
  assert.equal(g.rotatedCropRatio('16:9'), 9 / 16);
  assert.equal(g.rotatedCropRatio('9:16'), 16 / 9);
  assert.equal(g.rotatedCropRatio('4:5'), 5 / 4);
});

test('4:5 and 16:9 get matching outline icons', () => {
  assert.deepEqual(g.cropRatioIconSize('4:5'), { width: 22.4, height: 28 });
  assert.deepEqual(g.cropRatioIconSize('16:9'), { width: 28, height: 16 });
  assert.ok(g.cropRatioIconSize('16:9').width > g.cropRatioIconSize('16:9').height);
});

test('crop screen, editor frame map and drafts all include the new ratios', () => {
  assert.match(crop, /const OPTIONS = CROP_RATIO_OPTIONS;/);
  assert.match(crop, /cropRatioIconSize\(id\)/);
  assert.match(crop, /rotatedCropRatio\(mode as FixedPhotoRatio\)/);
  assert.match(crop, /ratioItem: \{ alignItems: 'center', minWidth: 54, gap: 6 \}/);
  assert.match(layout, /CROP_RATIO_ITEM_COUNT = 7/);
  assert.match(layout, /CROP_RATIO_ITEM_WIDTH = 54/);
  assert.match(editor, /const PHOTO_RATIOS:[\s\S]*?\{ id: '4:5', value: 4 \/ 5 \}[\s\S]*?\{ id: '16:9', value: 16 \/ 9 \}/);
  assert.match(draft, /type PhotoRatio = 'original' \| 'freeform' \| '1:1' \| '3:4' \| '4:5' \| '9:16' \| '16:9'/);
  assert.ok(fs.statSync('designs/esogram-photo-crop-ratios.png').size > 10000, 'crop ratio mockup exists');
});
