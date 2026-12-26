/**
 * Story Create flow checks.
 *
 * Home "Your story" and the bottom + button must open the same Create camera
 * and gallery picker. Story mode uses the new Create editor and posts the same
 * Story type as the + button's Story mode. The old Story editor route and its
 * screen must not exist or be referenced anywhere.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const read = (file) => fs.readFileSync(file, 'utf8');

// ---- Old Story editor and stale screens are gone --------------------------
for (const removed of [
  'app/story/editor.tsx',
  'src/screens/StoryEditorCanvas.tsx',
  'src/screens/StoryCamera.tsx',
  'app/story/your-story.tsx',
  'src/screens/StoryYourStory.tsx',
  'src/navigation/storyYourStoryDraft.ts',
]) {
  assert.equal(fs.existsSync(removed), false, `${removed} is deleted`);
}

// No source file still points at the old Story editor route or screens.
const roots = ['app', 'src', 'components', 'utils', 'lib', 'screens'];
const sourceFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) sourceFiles.push(full);
  }
}
for (const root of roots) if (fs.existsSync(root)) walk(root);
for (const file of sourceFiles) {
  const text = read(file);
  assert.ok(!/\/story\/editor\b/.test(text), `${file} has no old /story/editor route`);
  assert.ok(!/StoryEditorCanvas|StoryYourStory|storyYourStoryDraft/.test(text), `${file} has no old Story editor screen/draft`);
  assert.ok(!/src\/screens\/StoryCamera|screens\/StoryCamera/.test(text), `${file} has no old StoryCamera import`);
}

// ---- createFlow handoff keeps Story mode and audience ----------------------
const pushes = [];
const replaces = [];
const js = ts.transpileModule(read('src/navigation/createFlow.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
}).outputText;
function loadGuard(path) {
  const guard = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText)(guard, guard.exports);
  return guard.exports;
}
const curveGuard = loadGuard('lib/media/curveAvailability.ts');
const voiceGuard = loadGuard('lib/media/voiceEffectAvailability.ts');
const motionGuard = loadGuard('lib/media/motionBlurAvailability.ts');
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'expo-router') {
    return {
      router: {
        push: (target) => pushes.push(target),
        replace: (target) => replaces.push(target),
        back: () => {},
        canGoBack: () => false,
      },
    };
  }
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => true };
  if (id === '@esogram/audio-mixer') return {
    supportsMotionBlur: () => false, supportsSpeedCurve: () => false, supportsVoicePitch: () => false, supportsVoiceFilter: () => false,
  };
  if (id === '@/lib/media/curveAvailability') return curveGuard;
  if (id === '@/lib/media/voiceEffectAvailability') return voiceGuard;
  if (id === '@/lib/media/motionBlurAvailability') return motionGuard;
  if (id === './PostFlow') return { goToPostCrop: () => {} };
  throw new Error(`Unexpected import: ${id}`);
}, mod, mod.exports);

assert.equal(typeof mod.exports.openCreateStoryFlow, 'function', 'createFlow exposes the Story editor handoff');
mod.exports.openCreateCamera('story');
assert.deepEqual(pushes, ['/create-flow/camera?mode=story'], 'Story mode opens the Create camera');
pushes.length = 0;
mod.exports.openCreateCamera('post');
assert.deepEqual(pushes, ['/create-flow/camera?mode=post'], 'bottom + opens the camera by default');
pushes.length = 0;
mod.exports.openCreateStoryFlow(
  [{ id: 's1', uri: 'file:///photo.jpg', type: 'photo', width: 1080, height: 1920, duration: 0 }],
  { audience: 'CLOSE_FRIENDS' }
);
assert.deepEqual(pushes, ['/create-flow/editor'], 'Story editor handoff opens the new Create editor');
assert.equal(mod.exports.peekEditorHandoff().storyMode, true, 'handoff carries Story mode');
assert.equal(mod.exports.peekEditorHandoff().audience, 'CLOSE_FRIENDS', 'handoff carries the Story audience');

// Side by side: the Story entry and the + Story mode reach the same editor
// route with the same Story handoff; Post mode keeps storyMode false.
const storyNavigation = mod.exports.createRouterNavigation();
const media = [{ id: 's1', uri: 'file:///photo.jpg', type: 'photo', width: 1080, height: 1920, duration: 0 }];
replaces.length = 0;
storyNavigation.replace('Editor', { assets: media, type: 'post', direct: true, storyMode: true });
const fromStoryEntry = { path: replaces[0], handoff: mod.exports.peekEditorHandoff() };
replaces.length = 0;
storyNavigation.replace('Editor', { assets: media, type: 'post', direct: true, storyMode: false });
const fromPostEntry = { path: replaces[0], handoff: mod.exports.peekEditorHandoff() };
assert.equal(fromStoryEntry.path, '/create-flow/editor', 'Story Next opens the shared editor route');
assert.equal(fromPostEntry.path, '/create-flow/editor', '+ Post opens the same editor route');
assert.equal(fromStoryEntry.handoff.storyMode, true, 'Story entry turns on Story buttons in the editor');
assert.equal(fromPostEntry.handoff.storyMode, false, 'Post entry keeps the feed editor');
assert.equal(fromStoryEntry.handoff.assets[0].uri, fromPostEntry.handoff.assets[0].uri, 'both entries pass the same picked media shape');

// ---- Both Home and the bottom + open the same picker -----------------------
const home = read('app/(tabs)/home.jsx');
assert.match(home, /const handleAddStory = useCallback\(\(\) => \{[\s\S]{0,320}openCreateCamera\('story'\);[\s\S]{0,100}\}, \[\]\)/, 'Home Your story opens the Create picker in Story mode');
assert.match(home, /onAddStory=\{handleAddStory\}/, 'the Your story plus circle calls the handler');

const bottomBar = read('components/BottomTabBar.tsx');
assert.match(bottomBar, /const openCamera = \(\) => openCreateCamera\(\)/, 'bottom + still calls the shared Create action');

// ---- The picker and editor reuse the same Story flow -----------------------
const camera = read('src/screens/CameraScreen.tsx');
assert.ok(!camera.includes('/story/editor'), 'camera no longer routes to the old Story editor');
assert.ok(!camera.includes('goStory') && !camera.includes('useStoryStore'), 'camera no longer quick-publishes a Story outside the editor');
assert.match(camera, /storyMode,/, 'camera passes Story mode to the shared editor');
assert.match(camera, /navigation\.replace\('Editor', \{[\s\S]{0,320}storyMode,/, 'a camera capture opens the shared editor directly');
assert.ok(!camera.includes('Ready to edit') && !camera.includes('CAMERA_MODES'), 'camera has no Ready-to-edit page or mode selector');
assert.match(camera, /<MediaGalleryPicker[\s\S]{0,260}allowMultiple=\{!storyMode\}/, 'gallery picker is the same component for photos and Story');

const gallery = read('app/create-flow/gallery.tsx');
assert.match(gallery, /MediaGalleryPicker/, 'gallery route uses the shared gallery picker');
assert.match(gallery, /navigation\.push\('Editor', \{[\s\S]*?storyMode: mode === 'story'/, 'gallery picker pushes the editor with Story mode');
assert.ok(!gallery.includes('/story/editor') && !gallery.includes('onOpenStory'), 'gallery route no longer opens the old editor');
assert.equal(fs.existsSync('src/screens/GalleryPicker.tsx'), false, 'old mode-selector GalleryPicker is deleted');

const editorRoute = read('app/create-flow/editor.tsx');
assert.match(editorRoute, /storyMode=\{handoff\.storyMode === true\}/, 'new editor route passes Story mode to TikTokStyleEditor');
assert.match(editorRoute, /initialAudience=\{handoff\.audience === 'CLOSE_FRIENDS' \? 'CLOSE_FRIENDS' : 'EVERYONE'\}/, 'new editor route passes the Story audience');

// Story deep links and the story shortcut open the shared Story picker.
assert.match(read('app/create/story.tsx'), /Redirect href="\/create-flow\/gallery\?mode=story"/, '/create/story opens the shared picker in Story mode');
assert.match(read('app/create/story/picker.tsx'), /Redirect href="\/create-flow\/gallery\?mode=story"/, '/create/story/picker opens the shared picker in Story mode');
assert.match(read('app/story/camera.tsx'), /Redirect href="\/create-flow\/gallery\?mode=story"/, '/story/camera redirects to the shared picker in Story mode');

// ---- Both entries post through the same Story code -------------------------
const editor = read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx');
assert.match(editor, /const postStory = useCallback\(async \(targetAudience: 'EVERYONE' \| 'CLOSE_FRIENDS'(?:, unlockClean\?: \(files: string\[\]\) => void)?\) => \{/, 'both entries share one Story publisher');
assert.match(editor, /const row = await createStory\(\{[\s\S]+?audience: targetAudience,/, 'the API receives the checked Story audience');
assert.match(editor, /useStoryStore\.getState\(\)\.receiveStory\(\{/, 'the posted Story enters the tray immediately');
assert.match(editor, /const storyAudience = storyAudienceForPost\(audience\);[\s\S]{0,1200}void postStory\(storyAudience\)/, 'Your Story publishes the audience chosen in Settings');
const audienceJs = ts.transpileModule(read('src/screens/TikTokStyleEditor/storyAudience.ts'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;
const audienceModule = { exports: {} };
new Function('exports', audienceJs)(audienceModule.exports);
const { storyAudienceForPost } = audienceModule.exports;
assert.equal(storyAudienceForPost('EVERYONE'), 'EVERYONE');
assert.equal(storyAudienceForPost('CLOSE_FRIENDS'), 'CLOSE_FRIENDS');
assert.equal(storyAudienceForPost('FOLLOWERS_ONLY'), null, 'unsupported audiences cannot be broadened');
assert.equal(storyAudienceForPost(undefined), null);
assert.equal(storyAudienceForPost('SUBSCRIBERS'), null);

console.log('Story Create flow checks passed: Home Your story and + use the same picker/editor; old Story editor is deleted and unreachable.');
