/**
 * Plus button checks.
 *
 * The centre + in the bottom bar is the reference Create action. The
 * "Your story" plus on Home calls the same shared function for Story mode.
 * The top-right button on your own Profile is a Live icon that opens the
 * live stream setup, not the Create camera.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const read = (path) => fs.readFileSync(path, 'utf8');

// ---- The one shared Create action -----------------------------------------
const pushes = [];
let allowed = true;
const js = ts.transpileModule(read('src/navigation/createFlow.ts'), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ESNext,
    esModuleInterop: true,
  },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', js)((id) => {
  if (id === 'expo-router') {
    return {
      router: {
        push: (path) => pushes.push(path),
        replace: () => {},
        back: () => {},
        canGoBack: () => false,
      },
    };
  }
  if (id === '@/lib/restrictedActions') return { guardRestrictedAction: () => allowed };
  if (id === './PostFlow') return { goToPostCrop: () => {} };
  throw new Error(`Unexpected import: ${id}`);
}, mod, mod.exports);

mod.exports.openCreateCamera();
assert.deepEqual(pushes, ['/create-flow/camera?mode=post'], 'the bottom + opens the camera first');
pushes.length = 0;
mod.exports.openCreateCamera('story');
assert.deepEqual(pushes, ['/create-flow/camera?mode=story'], 'the Home story plus opens the same camera in Story mode');
pushes.length = 0;
allowed = false;
mod.exports.openCreateCamera();
assert.deepEqual(pushes, [], 'a restricted account cannot open the camera');
allowed = true;

// ---- Bottom bar is the reference ------------------------------------------
const bottomBar = read('components/BottomTabBar.tsx');
assert.match(bottomBar, /import \{ openCreateCamera \} from '@\/src\/navigation\/createFlow'/);
assert.match(bottomBar, /const openCamera = \(\) => openCreateCamera\(\)/, 'bottom + calls the shared Create action with no mode override');
assert.match(bottomBar, /renderCreate\(openCamera,/, 'the centre + uses that action');

// ---- Profile page top-right Live button -----------------------------------
const profile = read('components/profile/ProfileScreen.tsx');
assert.ok(!profile.includes('openCreateCamera'), 'the profile header no longer opens the Create camera');
assert.match(
  profile,
  /onLive=\{\(\) => \{[\s\S]{0,120}guardRestrictedAction\('live'\)[\s\S]{0,80}go\('\/live\/go'\)/,
  'ProfileHeader onLive opens the live stream setup behind the live restriction guard'
);
assert.ok(!profile.includes('createSheet'), 'the profile page has no separate Create menu');
assert.ok(!profile.includes('title="Create"'), 'the duplicate Create sheet is gone from the profile page');
assert.ok(!profile.includes('/create/post/picker'), 'the profile page does not keep old Post menu routes');
assert.ok(!profile.includes("go('/create/live')"), 'the profile page does not keep old Live menu routes');

const header = read('components/ProfileHeader.tsx');
assert.match(header, /onPress=\{onLive\}[\s\S]{0,160}accessibilityLabel="Live"[\s\S]{0,160}radio-outline/, 'the profile top-right button is the Live icon wired to onLive');
assert.ok(!header.includes('add-circle-outline'), 'the profile top-right plus icon is gone');
assert.match(profile, /<ProfileHeader[\s\S]{0,3000}onLive=\{\(\) => \{/, 'ProfileHeader onLive is passed from the profile screen');

// ---- Home "Your story" plus -----------------------------------------------
const home = read('app/(tabs)/home.jsx');
assert.match(
  home,
  /const handleAddStory = useCallback\(\(\) => \{[\s\S]{0,260}openCreateCamera\('story'\);[\s\S]{0,80}\}, \[\]\)/,
  'the Home story plus opens the same Create picker in Story mode'
);
assert.ok(!home.includes("router.push('/create/story')"), 'the Home story plus does not use a separate create route');
assert.match(home, /onAddStory=\{handleAddStory\}/, 'StoryTray add plus uses that handler');

const tray = read('components/StoryTray.tsx');
assert.match(tray, /onPress=\{onAddStory\}[\s\S]{0,220}Add to your story/, 'the story plus badge calls onAddStory');

// ---- /create deep link stays the same action ------------------------------
const createRoute = read('app/create.tsx');
assert.match(createRoute, /Redirect href="\/create-flow\/camera\?mode=post"/, '/create opens the same camera as the plus buttons');

// No duplicate Create menu remains in the active Profile or Home screens.
assert.ok(!/title="Create"|CreateSheet/.test(profile + '\n' + home), 'no duplicate Create menu exists in Profile or Home');

console.log('Plus button checks passed: bottom + and Profile top-right + use the shared Create action; Home story + opens the same picker in Story mode.');
