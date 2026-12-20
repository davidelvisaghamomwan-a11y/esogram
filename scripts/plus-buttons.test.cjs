/**
 * Plus button checks.
 *
 * The centre + in the bottom bar is the reference Create action. The
 * top-right + on your own Profile and the "Your story" plus on Home must call
 * the same shared function and open the same screen, with the same options in
 * the same order. There is no second Create menu.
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
assert.deepEqual(pushes, ['/create-flow/camera?mode=post'], 'the bottom + opens the camera at Post mode');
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

// ---- Profile page top-right + ---------------------------------------------
const profile = read('components/profile/ProfileScreen.tsx');
assert.match(profile, /import \{ openCreateCamera \} from '@\/src\/navigation\/createFlow'/, 'profile page reuses the same function as the bottom +');
assert.match(profile, /onCreate=\{\(\) => openCreateCamera\(\)\}/, 'the top-right + calls the same Create action');
assert.ok(!profile.includes('createSheet'), 'the profile page has no separate Create menu');
assert.ok(!profile.includes('title="Create"'), 'the duplicate Create sheet is gone from the profile page');
assert.ok(!profile.includes('/create/post/picker'), 'the profile page does not keep old Post menu routes');
assert.ok(!profile.includes("go('/create/live')"), 'the profile page does not keep old Live menu routes');

const header = read('components/ProfileHeader.tsx');
assert.match(header, /onPress=\{onCreate\}[\s\S]{0,160}accessibilityLabel="Create"[\s\S]{0,160}add-circle-outline/, 'the profile top-right + still calls onCreate');
assert.match(profile, /<ProfileHeader[\s\S]{0,3000}onCreate=\{\(\) => openCreateCamera\(\)\}/, 'ProfileHeader onCreate is wired to the shared action');

// ---- Home "Your story" plus -----------------------------------------------
const home = read('app/(tabs)/home.jsx');
assert.match(home, /const openCamera = useCallback\(\(\) => openCreateCamera\(\), \[\]\)/, 'home uses the same Create action as the bottom +');
assert.match(
  home,
  /const handleAddStory = useCallback\(\(\) => \{[\s\S]{0,260}openCamera\(\);[\s\S]{0,80}\}, \[openCamera\]\)/,
  'the Home story plus calls the same action as the bottom +'
);
assert.ok(!home.includes("openCreateCamera('story')"), 'the Home story plus does not open Story mode on its own');
assert.ok(!home.includes("router.push('/create/story')"), 'the Home story plus does not use a separate create route');
assert.match(home, /onAddStory=\{handleAddStory\}/, 'StoryTray add plus uses that handler');

const tray = read('components/StoryTray.tsx');
assert.match(tray, /onPress=\{onAddStory\}[\s\S]{0,220}Add to your story/, 'the story plus badge calls onAddStory');

// ---- /create deep link stays the same action ------------------------------
const createRoute = read('app/create.tsx');
assert.match(createRoute, /Redirect href="\/create-flow\/camera\?mode=post"/, '/create opens the same camera page as the plus buttons');

// No duplicate Create menu remains in the active Profile or Home screens.
assert.ok(!/title="Create"|CreateSheet/.test(profile + '\n' + home), 'no duplicate Create menu exists in Profile or Home');

console.log('Plus button checks passed: bottom +, Profile top-right + and Home story + all use the same Create action.');
