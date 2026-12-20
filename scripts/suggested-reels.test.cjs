/**
 * Suggested reels checks (Home row + Reels player hand-off).
 *
 * Node cannot run the app's feed gestures here, so this test proves the data
 * and wiring behind them:
 *   - only reels from accounts I do not follow, never mine, never seen,
 *     with no duplicate ids;
 *   - a refresh changes the order;
 *   - a tap opens `/reel/:id` with the row order, and the Reels player builds
 *     that exact list (swipe up/down through the other suggestions);
 *   - Back from a suggested reel tells Home to keep the feed and scroll spot;
 *   - the Home feed mounts the row between posts after the first post.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function loadModule(path, mocks = {}) {
  const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ESNext,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id in mocks) return mocks[id];
    if (id === './reels') return {};
    throw new Error(`Unexpected import: ${id}`);
  }, mod, mod.exports);
  return mod.exports;
}

const {
  SUGGESTED_REELS_LIMIT,
  SUGGESTED_REELS_TITLE,
  buildSuggestedReels,
  eligibleSuggestedReels,
  preserveHomeFeedOnReturn,
  resetHomeFeedPreserve,
  shouldPreserveHomeFeed,
  shuffleReels,
  suggestedReelPath,
} = loadModule('lib/suggestedReels.ts');
const { orderReels } = loadModule('lib/exploreViewer.ts');

function reel(id, username) {
  return {
    id,
    username,
    poster: `https://cdn.test/${id}.jpg`,
    video: `https://cdn.test/${id}.mp4`,
    caption: `reel ${id}`,
  };
}

// ---- Filters: unfollowed, not mine, unseen, no duplicates ----------------
assert.equal(SUGGESTED_REELS_TITLE, 'Suggested reels');

const reels = [
  reel('r1', 'alice'), // followed
  reel('r2', 'bob'), // eligible
  reel('r3', 'me'), // my own reel
  reel('r4', 'carol'), // eligible
  reel('r4', 'carol'), // duplicate id
  reel('r5', 'dave'), // already seen
  reel('r6', 'erin'), // blocked
  reel('r7', 'frank'), // private account I do not follow
  reel('r8', 'grace'), // hidden
  reel('r9', 'heidi'), // pending delete
  reel('r10', 'ivan'), // eligible
];
const users = {
  alice: {}, bob: {}, carol: {}, dave: {}, erin: {}, frank: { isPrivate: true }, grace: {}, heidi: {}, ivan: {},
};
const baseInput = {
  reels,
  me: 'me',
  following: ['alice'],
  users,
  viewedIds: ['r5'],
  blocked: ['erin'],
  hiddenIds: ['r8'],
  pendingDeleteIds: ['r9'],
};
assert.deepEqual(
  eligibleSuggestedReels(baseInput).map((item) => item.id),
  ['r2', 'r4', 'r10'],
  'own, followed, seen, blocked, private and removed reels are left out, and ids appear once'
);
assert.deepEqual(
  eligibleSuggestedReels({ ...baseInput, following: ['ALICE'], me: 'ME' }).map((item) => item.id),
  ['r2', 'r4', 'r10'],
  'handle checks ignore letter case'
);
assert.equal(eligibleSuggestedReels({ ...baseInput, reels: [reel('x', 'alice'), reel('y', 'me')] }).length, 0);

// ---- Refresh order: new order, same set, no duplicates --------------------
const many = Array.from({ length: 16 }, (_, index) => reel(`s${index + 1}`, `user${index + 1}`));
const unlimited = buildSuggestedReels({
  reels: many,
  me: 'me',
  following: [],
  random: () => 0,
});
assert.equal(unlimited.length, SUGGESTED_REELS_LIMIT, 'the row shows a fixed number of suggestions');
assert.equal(new Set(unlimited.map((item) => item.id)).size, unlimited.length, 'no duplicate reel ids');
const orderA = buildSuggestedReels({ reels: reels, ...baseInput, random: () => 0 }).map((item) => item.id);
const orderB = buildSuggestedReels({ reels: reels, ...baseInput, random: () => 0.999 }).map((item) => item.id);
assert.notDeepEqual(orderA, orderB, 'a refresh gives a new order');
assert.deepEqual([...orderA].sort(), [...orderB].sort(), 'a refresh keeps the same reels');
const shuffled = shuffleReels([1, 2, 3, 4], () => 0);
assert.deepEqual([...shuffled].sort(), [1, 2, 3, 4], 'shuffle keeps every item once');
assert.notDeepEqual(shuffled, [1, 2, 3, 4]);

// ---- Tap: open the tapped reel, swipe through the row order ----------------
const rowOrder = ['r4', 'r2', 'r10'];
const path = suggestedReelPath('r2', [...rowOrder, 'r2']);
assert.equal(path, '/reel/r2?source=home&order=r4,r2,r10', 'route keeps the row order without duplicates');
const params = new URL(`https://esogram.test${path}`).searchParams;
const parsedOrder = params.get('order').split(',').filter(Boolean);
assert.equal(params.get('source'), 'home');
assert.deepEqual(parsedOrder, rowOrder);
assert.equal(
  suggestedReelPath('r9', ['r2', 'r4']),
  '/reel/r9?source=home&order=r9,r2,r4',
  'a reel missing from the order is added at the front'
);
assert.equal(
  suggestedReelPath('a/b', ['a/b']),
  '/reel/a%2Fb?source=home&order=a%2Fb',
  'reel ids are encoded in the route'
);

// The Reels player builds its swipe list from that order, even when the main
// Reels store has the reels in another order.
const storeOrder = [reel('r10', 'ivan'), reel('r2', 'bob'), reel('r4', 'carol')];
const swipeOrder = orderReels({
  visible: storeOrder,
  order: parsedOrder,
  cachedPosts: {},
  getId: (item) => item.id,
  toReel: () => null,
});
assert.deepEqual(swipeOrder.map((item) => item.id), rowOrder, 'swiping moves through the other suggested reels in row order');
assert.equal(swipeOrder.findIndex((item) => item.id === 'r2'), 1, 'the player starts at the tapped reel');

// ---- Back: Home keeps the feed and scroll spot -----------------------------
resetHomeFeedPreserve();
assert.equal(shouldPreserveHomeFeed(), false, 'a normal Home focus still reloads the feed');
preserveHomeFeedOnReturn();
assert.equal(shouldPreserveHomeFeed(), true, 'the first Home focus effect after Back keeps the feed');
assert.equal(shouldPreserveHomeFeed(), true, 'the second Home focus effect in that return keeps the feed too');
resetHomeFeedPreserve();
assert.equal(shouldPreserveHomeFeed(), false, 'the next real visit refreshes again');

// ---- Wiring in the screens -------------------------------------------------
const home = fs.readFileSync('app/(tabs)/home.jsx', 'utf8');
assert.match(home, /import \{ SuggestedReels \} from '@\/components\/feed\/SuggestedReels'/);
assert.match(home, /import \{ shouldPreserveHomeFeed \} from '@\/lib\/suggestedReels'/);
assert.match(
  home,
  /\{index === 0 && feedView === 'forYou' \? \(\s*<SuggestedReels refreshToken=\{suggestedRefresh\} \/>\s*\) : null\}/,
  'the row sits between the first and second post of For you'
);
const sectionAt = home.indexOf('<SuggestedReels refreshToken={suggestedRefresh} />');
const postAt = home.indexOf('<PostCard');
assert.ok(postAt > 0 && sectionAt > postAt, 'the row renders after a post, not before it');
assert.ok(sectionAt < home.indexOf('index === 2 || (feedItems.length < 3'), 'the post layout and existing sections are unchanged');

assert.match(
  home,
  /if \(shouldPreserveHomeFeed\(\)\) return undefined;[\s\S]{0,120}void loadAiFirstPage\(\);/,
  'AI posts do not reload on return from a suggested reel'
);
assert.match(
  home,
  /if \(shouldPreserveHomeFeed\(\)\) \{[\s\S]{0,220}setSuggestedRefresh\(\(value\) => value \+ 1\);[\s\S]{0,260}scrollToOffset\(\{ offset, animated: false \}\)/,
  'returning from a suggested reel keeps posts, scrolls back to the same offset and refreshes only the suggestions order'
);
assert.match(
  home,
  /else \{\s*const coldStart = coldStartRefresh\.current;\s*coldStartRefresh\.current = false;\s*void loadFirstPage\(coldStart \? \{ forceLatest: true \} : undefined\);\s*\}/,
  'a normal Home focus still loads the feed'
);
assert.match(home, /setSuggestedRefresh\(\(value\) => value \+ 1\);[\s\S]{0,600}useReelsStore\.getState\(\)\.refresh\(\)/, 'pull to refresh reloads and reshuffles suggested reels');
assert.match(home, /homeScrollOffset\.current = event\.nativeEvent\.contentOffset\.y;/, 'Home records its scroll offset');

const row = fs.readFileSync('components/feed/SuggestedReels.tsx', 'utf8');
assert.match(row, /SUGGESTED_REELS_TITLE/, 'the row uses the exact "Suggested reels" title');
assert.match(row, /<ScrollView\s+horizontal/, 'the row scrolls sideways');
assert.match(row, /shuffleReels\(eligible\)\.slice\(0, SUGGESTED_REELS_LIMIT\)/, 'each render uses shuffled, unique, unseen suggestions');
assert.match(row, /eligibleSuggestedReels\(\{[\s\S]{0,260}viewedIds,/, 'already-seen reels are excluded');
assert.match(row, /preserveHomeFeedOnReturn\(\);[\s\S]{0,120}go\(suggestedReelPath\(reelId, order\)\)/, 'a tap hands the row order to the Reels player');
assert.match(row, /borderRadius: 8, overflow: 'hidden'/, 'thumbnails have rounded corners');
assert.match(row, /cardWidth[\s\S]{0,300}\/ 2\.45/, 'two full cards and part of the next fit the width');
assert.match(row, /resizeMode="cover"/);

const reelRoute = fs.readFileSync('app/reel/[reelId].tsx', 'utf8');
assert.match(reelRoute, /const \{ reelId: raw, order, from \} = useLocalSearchParams/, 'the player reads the order param');
assert.match(reelRoute, /<ReelFeed initialReelId=\{reelId\} reelOrder=\{reelOrder\}/, 'the player receives the tapped reel and the order');

const feed = fs.readFileSync('components/reels/ReelFeed.tsx', 'utf8');
assert.match(feed, /const pageIndexForView = opened\.current \? pageIndex : startPage;/, 'the tapped reel counts as the visible page on open');
assert.match(feed, /initialScrollIndex=\{startPage\}/, 'the player starts at the tapped reel');
assert.match(feed, /pagingEnabled/, 'swiping moves one full reel at a time');
assert.match(feed, /if \(currentPage\?\.kind === 'reel'\) markViewed\(currentPage\.reel\.id\);/, 'seen reels are recorded in the Reels store');

console.log('Suggested reels checks passed: filters, refresh order, tap route, swipe order, Back keeps Home feed, UI wiring.');
