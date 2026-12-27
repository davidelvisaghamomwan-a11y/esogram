/**
 * Rigid Create flow checks.
 *
 * The + / Create action opens the gallery picker. A picked photo or video opens
 * the shared editor at once. A camera capture also opens the editor at once.
 * There is no Ready-to-edit page, no Post/Story/Reel/Live selector bar and no
 * mode holder page in the flow. Back from the editor returns to the picker.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(file, 'utf8');
const roots = ['app', 'src', 'components', 'utils', 'lib'];
const files = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) files.push(full);
  }
}
for (const root of roots) if (fs.existsSync(root)) walk(root);

for (const file of files) {
  const text = read(file);
  assert.ok(!/Ready to edit/i.test(text), `${file} has no Ready-to-edit page text`);
  assert.ok(!/CAMERA_MODES/.test(text), `${file} has no Post/Story/Reel/Live camera mode list`);
  assert.ok(!/MODE_BAR/.test(text), `${file} has no gallery mode selector bar`);
  assert.ok(!/PILL_MODES/.test(text), `${file} has no floating type selector pill`);
  assert.ok(!/canvasMedia/.test(text), `${file} has no Ready-to-edit canvas holder`);
}

assert.equal(fs.existsSync('src/screens/GalleryPicker.tsx'), false, 'old selector GalleryPicker is deleted');

const createFlow = read('src/navigation/createFlow.ts');
assert.match(createFlow, /router\.push\(cameraPath\(mode\) as Href\)/, '+ opens the camera first');
assert.match(createFlow, /router\.push\(galleryPath\(audio\.template/, 'Use audio opens the gallery picker');

const createRoute = read('app/create.tsx');
assert.match(createRoute, /Redirect href="\/create-flow\/camera\?mode=post"/, '/create opens the camera first');
assert.match(read('app/create/story.tsx'), /Redirect href="\/create-flow\/gallery\?mode=story"/, 'Story deep link opens the gallery picker');
assert.match(read('app/story/camera.tsx'), /Redirect href="\/create-flow\/gallery\?mode=story"/, 'old story camera link opens the gallery picker');

const gallery = read('app/create-flow/gallery.tsx');
assert.match(gallery, /<MediaGalleryPicker[\s\S]*onPick=\{openPicked\}/, 'gallery route uses the shared picker');
assert.match(gallery, /navigation\.push\('Editor', \{[\s\S]*?direct: true/, 'a picked item pushes the editor directly');
assert.match(gallery, /onCamera=\{\(\) => router\.push\(cameraPath\(mode\) as Href\)\}/, 'gallery camera button opens capture');

const picker = read('src/components/MediaGalleryPicker.tsx');
assert.match(picker, /const finish = \(picked: MediaAsset\[\]\) => \{[\s\S]*?onPick\(picked\);/, 'single pick calls onPick at once');
assert.match(picker, /accessibilityLabel="Open camera"/, 'gallery exposes a camera button');

const camera = read('src/screens/CameraScreen.tsx');
assert.match(camera, /const openEditorWithAsset = \(asset: MediaAsset, videoSpeed = 1\) => \{[\s\S]*?navigation\.replace\('Editor'/, 'capture opens the editor directly');
assert.match(camera, /if \(photo\?\.uri && mountedRef\.current\) \{[\s\S]*?openEditorWithAsset\(\{/, 'a photo opens the editor without a preview page');
assert.match(camera, /setGalleryUri\(video\.uri\);[\s\S]*?openEditorWithAsset\(\{/, 'a video opens the editor without a preview page');
assert.match(camera, /navigation\.replace\('Editor', \{[\s\S]*?assets: picked,[\s\S]*?storyMode,/, 'a picked gallery item opens the editor directly');

const editorRoute = read('app/create-flow/editor.tsx');
assert.match(editorRoute, /router\.replace\('\/create-flow\/gallery\?mode=post' as Href\)/, 'editor back falls back to the gallery picker');

const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
assert.match(editor, /const mediaReady = Boolean\(clip && mediaState\.key === mediaKey && mediaState\.status === 'ready'\)/, 'editor tracks media readiness');
assert.match(editor, /onLoad=\{\(\) => markMedia\(mediaKey, true\)\}/, 'the active photo marks media ready after load');
assert.match(editor, /onLoad=\{\(\) => \{ syncWebVideoSettings\(\); markMedia\(mediaKey, true\); \}\}/, 'the active video marks media ready after load');
assert.match(editor, /disabled=\{!mediaReady\}/, 'Your Story and Next stay disabled until media is ready');
assert.match(editor, /if \(!mediaReady\) return;/, 'Next and Your Story ignore presses before media is ready');

const dock = read('src/screens/TikTokStyleEditor/editorChrome.tsx');
assert.match(dock, /const locked = busy \|\| disabled;/, 'dock locks actions while media loads');
assert.match(dock, /accessibilityLabel=\{storyLabel\} onPress=\{onStory\} disabled=\{locked\}/, 'Your Story is disabled until media loads');
assert.doesNotMatch(dock, /accessibilityLabel="Edit video"/, 'the dock has no Edit button');
assert.match(dock, /accessibilityLabel="Next" onPress=\{onNext\} disabled=\{locked\}/, 'Next is disabled until media loads');

console.log('Rigid Create flow checks passed: gallery > editor only; capture > editor; selector/Ready-to-edit removed; preview loading guards added.');
