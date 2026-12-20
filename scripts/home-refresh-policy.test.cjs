const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const output = ts.transpileModule(fs.readFileSync('lib/homeRefreshPolicy.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext },
}).outputText;
const mod = { exports: {} };
new Function('module', 'exports', output)(mod, mod.exports);
const { HOME_BACKGROUND_REFRESH_MS, shouldRefreshHomeAfterBackground } = mod.exports;

assert.equal(HOME_BACKGROUND_REFRESH_MS, 60_000);
assert.equal(shouldRefreshHomeAfterBackground(null, 100_000), false, 'no background time is not a resume');
assert.equal(shouldRefreshHomeAfterBackground(undefined, 100_000), false);
assert.equal(shouldRefreshHomeAfterBackground(Number.NaN, 100_000), false, 'a bad timestamp never refreshes');
assert.equal(shouldRefreshHomeAfterBackground(100_000, 99_000), false, 'a backwards clock never refreshes');
const start = 1_000_000;
assert.equal(shouldRefreshHomeAfterBackground(start, start), false, '0 s in background keeps the feed');
assert.equal(shouldRefreshHomeAfterBackground(start, start + 59_999), false, '59.999 s in background keeps the feed and scroll');
assert.equal(shouldRefreshHomeAfterBackground(start, start + 60_000), true, 'exactly 60 s refreshes Home');
assert.equal(shouldRefreshHomeAfterBackground(start, start + 120_000), true, '2 min refreshes Home');

const home = fs.readFileSync('app/(tabs)/home.jsx', 'utf8');
assert.match(home, /import \{ shouldRefreshHomeAfterBackground \} from '@\/lib\/homeRefreshPolicy'/, 'Home uses the shared 60 s rule');
assert.match(home, /const coldStartRefresh = useRef\(true\)/, 'a cold start always refreshes');
assert.match(home, /loadFirstPage\(coldStart \? \{ forceLatest: true \} : undefined\)/, 'the first Home open forces the latest page');
assert.ok(!home.includes("if (state === 'active' && !wasActive) void loadFirstPage();"), 'a native resume no longer reloads Home on every return');
assert.match(home, /if \(state === 'background' && previous !== 'background'\) \{\s*backgroundedAt\.current = Date\.now\(\);/, 'Home records when the app goes to background');
assert.match(home, /if \(shouldRefreshHomeAfterBackground\(since, Date\.now\(\)\)\) \{\s*if \(homeFocused\.current && feedViewReadyRef\.current\) refreshHomeOnResume\.current\(\);\s*else resumeRefreshDue\.current = true;/, 'only a 60+ second background pause refreshes Home');
assert.match(home, /const refreshHomeSections = useCallback\(\(includeAi\) => \{[\s\S]{0,320}loadFirstPage\(\{ forceLatest: true \}\)/, 'the resume refresh reloads the latest Home page');
assert.match(home, /const scrollHomeToTop = useCallback\(\(\) => \{\s*queuedHome\.current = null;\s*setNewHomeCount\(0\);\s*homeScrollOffset\.current = 0;\s*listRef\.current\?\.scrollToOffset\(\{ offset: 0, animated: false \}\);\s*\}, \[\]\)/, 'the latest refresh clears the new-posts queue and scrolls to the top');
assert.match(home, /if \(!forceLatest && Platform\.OS !== 'web' && visibleIndex > 0 && incoming > 0\)/, 'forced latest refresh replaces the feed instead of queueing behind a pill');
assert.match(home, /if \(forceLatest\) scrollHomeToTop\(\);/, 'a forced refresh returns to the top after the latest posts arrive');

console.log('Home refresh policy checks passed');
