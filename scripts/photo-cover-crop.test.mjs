/**
 * Cover crop tests. They run the real crop geometry and check that the Edit
 * cover preview, saved cover and final cover capture share the same transform.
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
new Function('module', 'exports', 'require', transpile(read('src/screens/TikTokStyleEditor/photoCoverCrop.ts')))(mod, mod.exports, () => { throw new Error('no imports'); });
const g = mod.exports;
const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
const draft = read('src/screens/TikTokStyleEditor/editorDraft.ts');
const mockup = read('designs/esogram-photo-cover-editor.html');

test('a new cover is centred and fully zoomed out', () => {
  assert.deepEqual(g.clampCoverCrop({ scale: 1, x: 0.4, y: -0.2 }), { scale: 1, x: 0, y: 0 });
  assert.deepEqual(g.clampCoverCrop({ scale: 0.2, x: 0, y: 0 }), { scale: 1, x: 0, y: 0 });
});

test('pinch zooms between 1x and 3x and keeps the picture inside the frame', () => {
  const zoomed = g.pinchCoverCrop({ scale: 1, x: 0, y: 0 }, 2);
  assert.equal(zoomed.scale, 2);
  assert.equal(g.pinchCoverCrop(zoomed, 20).scale, 3);
  assert.equal(g.pinchCoverCrop(zoomed, 0.01).scale, 1);
});

test('drag moves the zoomed cover and stops at the picture edge', () => {
  const zoomed = { scale: 2, x: 0, y: 0 };
  const moved = g.dragCoverCrop(zoomed, 45, -30, 300, 400);
  assert.ok(Math.abs(moved.x - 0.15) < 1e-9);
  assert.ok(Math.abs(moved.y + 0.075) < 1e-9);
  const edge = g.dragCoverCrop(zoomed, 1000, -1000, 300, 400);
  assert.equal(edge.x, 0.5);
  assert.equal(edge.y, -0.5);
});

test('a wide picture can pan at 1x; a tall picture can pan up and down', () => {
  const wide = g.clampCoverCrop({ scale: 1, x: 1, y: 1 }, 4 / 5);
  assert.ok(wide.x > 0.03 && wide.x < 0.04);
  assert.equal(wide.y, 0);
  const tall = g.clampCoverCrop({ scale: 1, x: 1, y: 1 }, 2 / 3);
  assert.equal(tall.x, 0);
  assert.ok(tall.y > 0.05 && tall.y < 0.07);
});

test('preview and capture use the same transform values', () => {
  assert.deepEqual(g.coverCropStyle({ scale: 2, x: 0.25, y: -0.1 }, 300, 400), [
    { translateX: 75 }, { translateY: -40 }, { scale: 2 },
  ]);
  assert.match(editor, /transform: coverCropStyle\(liveCrop, width, height\)/);
  assert.match(editor, /onCropChange=\{\(next\) => setCover\(\(current\) => current[\s\S]*?crop: next \}/);
  assert.match(editor, /onPanResponderMove:[\s\S]*?pinchCoverCrop\([\s\S]*?dragCoverCrop\(/);
  assert.match(editor, /onPanResponderMove:[\s\S]*?next = dragCoverCrop\(/);
  assert.match(editor, /<CoverArt uri=\{cover\.uri\}[^\n]*crop=\{cover\.crop\} aspect=\{cover\.aspect\}/g);
  assert.equal((editor.match(/<CoverArt uri=\{cover\.uri\}/g) ?? []).length, 4);
});

test('cover crop is saved with the cover and restored from drafts', () => {
  assert.match(draft, /cover\?: \{[^\n]*crop\?: \{ scale: number; x: number; y: number \}; aspect\?: number \}/);
  assert.match(editor, /cover: cover \? \{ \.\.\.cover, text: coverText, color: coverColor \} : undefined/);
  assert.match(editor, /setCover\(\{ uri: draft\.cover\.uri, kind: draft\.cover\.kind, crop: draft\.cover\.crop, aspect: draft\.cover\.aspect \}\)/);
  assert.match(editor, /coverBackup\.current = \{ cover, text: coverText, color: coverColor, time: coverTimeMs \}/);
});

test('the mockup and the editor show the same zoomed crop state', () => {
  assert.match(mockup, /transform:translate\(10px,-5px\) scale\(1\.42\)/);
  assert.match(mockup, /class="zoomBadge">1\.4×<\/div>/);
  assert.match(editor, /coverCropScale > 1\.02/);
  assert.match(editor, /coverCropScale\.toFixed\(1\)}×/);
});

test('the cover crop preview owns touch while dragging and resets with a new cover', () => {
  assert.match(editor, /scrollEnabled=\{!coverCropping\}/);
  assert.match(editor, /Drag the photo to adjust the cover/);
  assert.match(editor, /onPanResponderTerminationRequest: \(\) => false/);
  assert.match(editor, /useEffect\(\(\) => \{\n\s*const next = clampCoverCrop\(\{[\s\S]*?\}, safeAspect\);[\s\S]*?\}, \[uri, cropScale, cropX, cropY, safeAspect\]\)/);
});
