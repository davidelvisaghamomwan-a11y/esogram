/**
 * Crop picture gesture tests. Runs the real crop geometry in Node and checks
 * the crop page wiring (picture inside frame moves, handles resize only).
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
new Function('module', 'exports', 'require', transpile(read('src/screens/TikTokStyleEditor/cropGestures.ts')))(mod, mod.exports, () => { throw new Error('no imports'); });
const g = mod.exports;

const img = { x: 0, y: 0, w: 300, h: 300 };
const frame = { x: 50, y: 50, w: 200, h: 200 };
const fit = g.fitPicture(img, frame);

test('fit covers the frame and is centred; drag at fit stops at picture edge', () => {
  assert.deepEqual(fit, { scale: 1, tx: 0, ty: 0 });
  // No room to move at scale 1: the frame is already the whole picture edge.
  assert.deepEqual(g.clampPicture(img, frame, { scale: 1, tx: -100, ty: 0 }, 0), fit);
  // Drag allows only the small elastic bounce, then release clamps back.
  const bounced = g.dragPicture({ img, frame, start: fit, dx: -100, dy: 0 });
  assert.equal(bounced.tx, -g.CROP_DRAG_BOUNCE);
  assert.deepEqual(g.clampPicture(img, frame, bounced, 0), fit);
});

test('one finger drag moves the zoomed picture left, right, up and down inside a fixed frame', () => {
  const zoomed = { scale: 2, tx: 0, ty: 0 };
  assert.deepEqual(g.dragPicture({ img, frame, start: zoomed, dx: -60, dy: 0 }), { scale: 2, tx: -60, ty: 0 });
  assert.deepEqual(g.dragPicture({ img, frame, start: zoomed, dx: 60, dy: 0 }), { scale: 2, tx: 60, ty: 0 });
  assert.deepEqual(g.dragPicture({ img, frame, start: zoomed, dx: 0, dy: -45 }), { scale: 2, tx: 0, ty: -45 });
  assert.deepEqual(g.dragPicture({ img, frame, start: zoomed, dx: 0, dy: 45 }), { scale: 2, tx: 0, ty: 45 });
  // The frame is not part of this function: it stays at the same place and size.
  assert.deepEqual({ ...frame }, { x: 50, y: 50, w: 200, h: 200 });
});

test('drag too far stops at picture edge with small bounce, then springs back', () => {
  const zoomed = { scale: 2, tx: 0, ty: 0 };
  const far = g.dragPicture({ img, frame, start: zoomed, dx: -999, dy: 999 });
  assert.equal(far.tx, -100 - g.CROP_DRAG_BOUNCE);
  assert.equal(far.ty, 100 + g.CROP_DRAG_BOUNCE);
  const settled = g.clampPicture(img, frame, far, 0);
  // At 2x, the picture edge meets the frame edge: no gap and no over-drag.
  assert.equal(settled.tx, -100);
  assert.equal(settled.ty, 100);
  assert.equal(settled.scale, 2);
});

test('pinch out enlarges around the pinch centre without a jump', () => {
  const mid = { x: 200, y: 150 };
  const start = fit;
  const next = g.pinchPicture({ img, frame, start, startMid: mid, currentMid: mid, startDistance: 100, distance: 200 });
  assert.ok(next.scale > 1 && next.scale <= 2.001);
  // The picture point that was under the fingers stays under the fingers.
  const pointBefore = (mid.x - (img.x + img.w / 2 + start.tx)) / start.scale;
  const pointAfter = (mid.x - (img.x + img.w / 2 + next.tx)) / next.scale;
  assert.ok(Math.abs(pointBefore - pointAfter) < 0.001);
});

test('pinch in never shrinks below cover: no gap inside frame ever', () => {
  const start = { scale: 2, tx: -120, ty: 80 };
  const next = g.pinchPicture({
    img, frame, start,
    startMid: { x: 120, y: 150 }, currentMid: { x: 120, y: 150 },
    startDistance: 200, distance: 40,
  });
  assert.equal(next.scale, 1);
  assert.deepEqual(next, { scale: 1, tx: 0, ty: 0 });
  const bounds = g.coverBounds(img, frame, next.scale, 0);
  assert.ok(next.tx >= bounds.minX && next.tx <= bounds.maxX);
  assert.ok(next.ty >= bounds.minY && next.ty <= bounds.maxY);
});

test('pinch moving both fingers keeps the same source point under their midpoint', () => {
  const start = { scale: 2, tx: -40, ty: 30 };
  const startMid = { x: 140, y: 150 };
  const currentMid = { x: 170, y: 160 };
  const next = g.pinchPicture({ img, frame, start, startMid, currentMid, startDistance: 120, distance: 180 });
  const sourceX = (startMid.x - (150 + start.tx)) / start.scale;
  const sourceY = (startMid.y - (150 + start.ty)) / start.scale;
  const afterX = (currentMid.x - (150 + next.tx)) / next.scale;
  const afterY = (currentMid.y - (150 + next.ty)) / next.scale;
  assert.ok(Math.abs(sourceX - afterX) < 0.05);
  assert.ok(Math.abs(sourceY - afterY) < 0.05);
});

test('double tap toggles fit frame and 2x centred; reset returns centred fit', () => {
  const twoX = g.togglePictureZoom(img, frame, fit);
  assert.deepEqual(twoX, { scale: 2, tx: 0, ty: 0 });
  assert.deepEqual(g.togglePictureZoom(img, frame, twoX), fit);
  // Any moved or zoomed state goes back to fit.
  assert.deepEqual(g.togglePictureZoom(img, frame, { scale: 1.5, tx: 30, ty: -10 }), fit);
  assert.deepEqual(g.fitPicture(img, frame), fit);
});

test('Done saves the exact visible part: offset and zoom survive the round trip', () => {
  const picture = { scale: 2.4, tx: -70, ty: 42 };
  const saved = g.pictureToEditorTransform(img, frame, picture);
  assert.equal(saved.scale, 2.4);
  assert.ok(Math.abs(saved.x - -0.35) < 0.001);
  assert.ok(Math.abs(saved.y - 0.21) < 0.001);
  const reopened = g.editorTransformToPicture(img, frame, saved);
  assert.ok(Math.abs(reopened.scale - picture.scale) < 0.001);
  assert.ok(Math.abs(reopened.tx - picture.tx) < 0.001);
  assert.ok(Math.abs(reopened.ty - picture.ty) < 0.001);
  // Fit maps to the editor's untouched default: scale 1, no offset.
  assert.deepEqual(g.pictureToEditorTransform(img, frame, fit), { scale: 1, x: 0, y: 0 });
});

test('crop restores saved 4:5 and 16:9 ratios from drafts', () => {
  const crop = read('src/screens/TikTokStyleEditor/photoCrop.tsx');
  const line = crop.split('\n').find((entry) => entry.includes('const [ratio, setRatio] = useState'));
  assert.ok(line);
  const init = transpile(`${line}\nreturn ratio;`);
  const restore = new Function('value', 'OPTIONS', 'useState', init);
  const options = ['original', 'freeform', '3:4', '1:1', '4:5', '9:16', '16:9'].map((id) => ({ id }));
  const useState = (value) => [value, () => {}];
  assert.equal(restore('4:5', options, useState), '4:5');
  assert.equal(restore('16:9', options, useState), '16:9');
  assert.equal(restore('1:1', options, useState), '1:1');
  assert.equal(restore('invalid', options, useState), 'original');
});

test('crop page wires inside drag, pinch limits, double tap, reset and keeps handles', () => {
  const crop = read('src/screens/TikTokStyleEditor/photoCrop.tsx');
  // The frame interior no longer captures the picture gesture.
  assert.doesNotMatch(crop, /frameMovePan/);
  assert.match(crop, /accessibilityLabel="Move or zoom picture"/);
  assert.match(crop, /picturePan\.panHandlers/);
  // Frame handles are unchanged and still resize only the frame.
  for (const label of ['Top left frame handle', 'Top right frame handle', 'Bottom left frame handle', 'Bottom right frame handle', 'Top frame edge', 'Bottom frame edge', 'Left frame edge', 'Right frame edge']) {
    assert.match(crop, new RegExp(label), `missing handle ${label}`);
  }
  assert.match(crop, /pinchPicture\(/);
  assert.match(crop, /dragPicture\(/);
  assert.match(crop, /togglePictureZoom\(/);
  assert.match(crop, /now - lastTapRef\.current < 300/);
  assert.match(crop, /accessibilityLabel="Reset picture"/);
  assert.match(crop, /pictureToEditorTransform\(img, f, current\.current\)/);
  assert.match(crop, /editorTransformToPicture\(imageRect, startFrame, transform\)/);
  assert.match(crop, /onPress=\{onClose\}/, 'Cancel closes without saving');
  // Video pinch uses the same focal-point rule.
  const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
  assert.match(editor, /videoPinchFocal/);
  assert.match(editor, /Keep the video point under the pinch centre/);
});
