/**
 * Smart Touch + Fast Response checks.
 *
 * Node cannot drive the native gesture layer here, so this test proves the
 * behaviour of the shared primitives and the wiring of every area:
 *   1. press feedback: scale 0.96 + opacity 0.82, on press-in, in 40 ms
 *   2. touch area: hitSlop maths reaches 44 x 44 for small icons
 *   3. haptics: light / selection / success helpers never throw
 *   4. SmartPressable: press-in starts the animation at once, haptic fires on
 *      press-in and on long press, layout style stays untouched
 *   5. gestures and wiring in Home, Reels, Search, Profile, Create, Messages
 *   6. speed rules: memoized Home row, cached media, media surfaces unchanged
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
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (id in mocks) return mocks[id];
    throw new Error(`Unexpected import: ${id}`);
  }, mod, mod.exports);
  return mod.exports;
}

function read(path) {
  return fs.readFileSync(path, 'utf8');
}

// ---- 1 & 2. Constants and hitSlop maths -----------------------------------
const touch = loadModule('lib/smartTouch.ts');
assert.equal(touch.PRESS_SCALE, 0.96, 'press scale is 0.96');
assert.ok(touch.PRESS_OPACITY < 1 && touch.PRESS_OPACITY > 0.6, 'press opacity is a light dim');
assert.ok(touch.PRESS_IN_MS > 0 && touch.PRESS_IN_MS < 50, 'press-in feedback is under 50 ms');
assert.equal(touch.PRESS_IN_MS, 40);
assert.ok(touch.PRESS_OUT_MS > 0, 'release animation has a duration');
assert.equal(touch.MIN_TOUCH_SIZE, 44);

assert.equal(touch.hitSlopFor(24), 10, '24 px icon gains 10 px per side -> 44');
assert.equal(touch.hitSlopFor(28), 8, '28 px icon gains 8 px per side -> 44');
assert.equal(touch.hitSlopFor(44), 0, '44 px target needs no hitSlop');
assert.equal(touch.hitSlopFor(48), 0, 'bigger targets need no hitSlop');
assert.ok(17 + touch.hitSlopFor(17) * 2 >= 44, '17 px close icon reaches 44 px');
assert.equal(touch.hitSlopFor(24, 48), 12, 'custom minimum works');

assert.equal(touch.resolveHitSlop(undefined, 24), 10);
assert.equal(touch.resolveHitSlop(4, 24), 10, 'larger of number hitSlop and touchSize wins');
assert.equal(touch.resolveHitSlop(14, 24), 14, 'existing larger hitSlop stays');
assert.deepEqual(touch.resolveHitSlop({ top: 2, left: 20 }, 24), {
  top: 10,
  bottom: 10,
  left: 20,
  right: 10,
});
assert.equal(touch.resolveHitSlop(6), 6, 'no touchSize keeps existing hitSlop');
assert.equal(touch.resolveHitSlop(undefined), undefined);

// ---- 3. Haptics ------------------------------------------------------------
const hapticCalls = [];
const hapticsMock = {
  ImpactFeedbackStyle: { Light: 'Light' },
  NotificationFeedbackType: { Success: 'Success' },
  impactAsync: (style) => {
    hapticCalls.push(['impact', style]);
    return Promise.resolve();
  },
  selectionAsync: () => {
    hapticCalls.push(['selection']);
    return Promise.resolve();
  },
  notificationAsync: (type) => {
    hapticCalls.push(['notification', type]);
    return Promise.resolve();
  },
};
const haptics = loadModule('lib/haptics.ts', { 'expo-haptics': hapticsMock });

haptics.lightHaptic();
haptics.selectionHaptic();
haptics.successHaptic();
haptics.playHaptic('none');
haptics.playHaptic(undefined);
assert.deepEqual(hapticCalls, [
  ['impact', 'Light'],
  ['selection'],
  ['notification', 'Success'],
]);
hapticCalls.length = 0;
haptics.playHaptic('light');
haptics.playHaptic('selection');
haptics.playHaptic('success');
assert.deepEqual(hapticCalls, [
  ['impact', 'Light'],
  ['selection'],
  ['notification', 'Success'],
]);

// A device without haptics must never break the action.
hapticsMock.impactAsync = () => Promise.reject(new Error('no motor'));
hapticsMock.selectionAsync = () => {
  throw new Error('unsupported');
};
hapticsMock.notificationAsync = () => Promise.reject(new Error('no motor'));
assert.doesNotThrow(() => {
  haptics.lightHaptic();
  haptics.selectionHaptic();
  haptics.successHaptic();
});

// ---- 4. SmartPressable behaviour ------------------------------------------
const playCalls = [];
const timingCalls = [];
const reanimatedMock = {
  createAnimatedComponent: (Component) => Component,
  Easing: { out: (fn) => fn, quad: (value) => value },
  useSharedValue: (initial) => ({ value: initial }),
  useAnimatedStyle: (factory) => factory(),
  withTiming: (value, config) => {
    timingCalls.push({ value, config });
    return value;
  },
};
const smartMocks = {
  react: {
    forwardRef: (render) => ({ render, __forwardRef: true }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
  },
  'react/jsx-runtime': {
    jsx: (type, props) => ({ type, props }),
    jsxs: (type, props) => ({ type, props }),
    Fragment: 'Fragment',
  },
  'react-native': { Pressable: 'Pressable', StyleSheet: { create: (styles) => styles } },
  'react-native-reanimated': reanimatedMock,
  '@/lib/haptics': { playHaptic: (kind) => playCalls.push(kind) },
  '@/lib/smartTouch': touch,
};
const smartModule = loadModule('components/SmartPressable.tsx', smartMocks);
const SmartPressable = smartModule.SmartPressable;
assert.ok(SmartPressable && SmartPressable.__forwardRef, 'SmartPressable forwards refs');
assert.ok(read('components/SmartPressable.tsx').includes('Animated.createAnimatedComponent(Pressable)'));
assert.ok(smartModule.default === SmartPressable);

function renderSmart(props) {
  timingCalls.length = 0;
  playCalls.length = 0;
  const Comp = smartModule.SmartPressable;
  return Comp.render({ accessibilityRole: 'button', ...props }, null);
}

// Idle state: no scale change, layout style kept, animated style appended.
let pressedEvents = 0;
let element = renderSmart({
  onPress: () => {},
  style: ({ pressed }) => ({ opacity: pressed ? 0.5 : 1, width: 48 }),
  children: ({ pressed }) => `pressed:${pressed}`,
});
assert.equal(element.type, 'Pressable');
assert.equal(element.props.hitSlop, undefined);
assert.ok(Array.isArray(element.props.style));
assert.deepEqual(element.props.style[0], { opacity: 1, width: 48 }, 'function style resolved');
assert.deepEqual(element.props.style[1], { transform: [{ scale: 1 }], opacity: 1 }, 'animated style');
assert.equal(element.props.children, 'pressed:false');
assert.equal(element.props.accessibilityRole, 'button', 'other props pass through');

// Press-in: 40 ms timing to 0.96 scale and 0.82 opacity, before release.
const event = { nativeEvent: { locationX: 1, locationY: 1 } };
element = renderSmart({
  haptic: 'selection',
  onPressIn: () => {
    pressedEvents++;
  },
  onPressOut: () => {
    pressedEvents++;
  },
  onPress: () => {
    pressedEvents++;
  },
});
element.props.onPressIn(event);
assert.equal(pressedEvents, 1, 'user onPressIn runs at once');
assert.deepEqual(timingCalls[0], {
  value: 0.96,
  config: { duration: 40, easing: reanimatedMock.Easing.quad },
});
assert.equal(timingCalls[1].value, 0.82);
assert.equal(timingCalls[1].config.duration, 40);
assert.ok(timingCalls[0].config.duration < 50, 'press-in is quicker than 50 ms');
assert.deepEqual(playCalls, ['selection'], 'haptic fires on press-in, not release');
element.props.onPressOut(event);
assert.equal(pressedEvents, 2);
assert.equal(timingCalls[2].value, 1, 'scale returns to 1 on release');
assert.equal(timingCalls[2].config.duration, touch.PRESS_OUT_MS);
assert.equal(timingCalls[3].value, 1, 'opacity returns to 1 on release');
assert.deepEqual(playCalls, ['selection'], 'release does not repeat the haptic');
element.props.onPress(event);
assert.equal(pressedEvents, 3, 'onPress passes through immediately');

// No haptic prop: press-in stays silent.
element = renderSmart({ onPress: () => {} });
element.props.onPressIn(event);
assert.deepEqual(playCalls, []);
assert.equal(timingCalls[0].value, 0.96, 'every button still animates');

// Long press: light haptic then the menu handler.
const longPress = [];
element = renderSmart({ onLongPress: () => longPress.push('opened'), onPress: () => {} });
element.props.onLongPress(event);
assert.deepEqual(playCalls, ['light']);
assert.deepEqual(longPress, ['opened']);
element = renderSmart({ onPress: () => {} });
assert.equal(element.props.onLongPress, undefined, 'no handler when no long press');

// Touch target: touchSize adds hitSlop, existing larger insets stay.
element = renderSmart({ onPress: () => {}, touchSize: 24 });
assert.equal(element.props.hitSlop, 10);
element = renderSmart({ onPress: () => {}, touchSize: 24, hitSlop: 4 });
assert.equal(element.props.hitSlop, 10);
element = renderSmart({ onPress: () => {}, touchSize: 17, hitSlop: { left: 20 } });
assert.deepEqual(element.props.hitSlop, { top: 14, bottom: 14, left: 20, right: 14 });
element = renderSmart({ onPress: () => {}, touchSize: 48 });
assert.equal(element.props.hitSlop, undefined);
element = renderSmart({ onPress: () => {} });
assert.equal(element.props.pressScale, undefined, 'pressScale is not sent to the host view');

// Disabled: no haptic while disabled.
element = renderSmart({ onPress: () => {}, disabled: true, haptic: 'light' });
element.props.onPressIn(event);
assert.deepEqual(playCalls, []);
assert.equal(element.props.disabled, true);

// ---- 5. Area wiring --------------------------------------------------------
const converted = {
  Home: [
    'app/(tabs)/home.jsx',
    'components/StoryTray.tsx',
    'components/feed/SuggestedReels.tsx',
    'components/feed/FeedHeader.tsx',
    'components/feed/SuggestedPostCard.tsx',
    'components/feed/AiCharacterPostCard.tsx',
    'components/posts/PostCard.tsx',
    'components/posts/PostHeader.tsx',
    'components/posts/PostActionBar.tsx',
    'components/posts/PostLikes.tsx',
    'components/posts/PostCommentsPreview.tsx',
    'components/posts/PostMedia.tsx',
    'components/posts/PostOptionsModal.tsx',
    'components/posts/TaggedPeopleSheet.tsx',
  ],
  Reels: [
    'components/reels/ReelFeed.tsx',
    'components/reels/ReelActions.tsx',
    'components/reels/ReelInfo.tsx',
    'components/reels/ReelGrid.tsx',
    'components/reels/ReelCommentsSheet.tsx',
    'components/reels/ReelShareSheet.tsx',
    'components/reels/ReelGiftSheet.tsx',
    'components/reels/ReelSheet.tsx',
  ],
  Search: [
    'components/search/SearchBar.tsx',
    'components/search/SearchResultsView.tsx',
    'components/search/TrendingNow.tsx',
    'components/discover/DiscoverSearchScreen.tsx',
    'components/discover/SearchTabs.tsx',
    'components/discover/SearchRows.tsx',
    'components/explore/SearchResults.tsx',
    'components/explore/ExploreGrid.tsx',
    'components/explore/Tile.tsx',
    'components/RecentSearchRow.tsx',
  ],
  Profile: [
    'components/ProfileHeader.tsx',
    'components/ProfileTabs.tsx',
    'components/profile/ProfileScreen.tsx',
    'components/profile/ui.tsx',
    'components/profile/CommentsSheet.tsx',
    'components/profile/PostsViewer.tsx',
  ],
  Create: [
    'src/screens/CameraScreen.tsx',
    'src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx',
    'src/components/EditorToolbar.tsx',
    'src/components/GalleryGrid.tsx',
    'src/components/VideoTimeline.tsx',
    'src/components/MediaGalleryPicker.tsx',
    'app/create/reel.tsx',
  ],
  Messages: [
    'app/direct/inbox.tsx',
    'app/direct/t/[threadId]/index.tsx',
    'components/dm/ThreadRow.tsx',
    'components/dm/Composer.tsx',
    'components/dm/ChatHeader.tsx',
    'components/dm/MessageBubble.tsx',
    'components/dm/RequestRow.tsx',
    'components/dm/RequestsScreen.tsx',
    'components/dm/DmSidebar.tsx',
    'components/dm/ActiveCallBar.tsx',
  ],
};
for (const [area, files] of Object.entries(converted)) {
  for (const file of files) {
    assert.ok(read(file).includes('@/components/SmartPressable'), `${area}: ${file} uses SmartPressable`);
  }
}

// No raw React Native Pressable/TouchableOpacity import is left in the six
// areas (media gesture surfaces below use RNPressable on purpose).
const rawRnImport = /import\s*(?:type\s*)?\{([^;{}]*)\}\s*from\s*'react-native'/g;
function hasRawPressableImport(source) {
  rawRnImport.lastIndex = 0;
  let match;
  while ((match = rawRnImport.exec(source))) {
    const names = match[1].split(',').map((part) => part.trim().replace(/^type\s+/, ''));
    if (names.some((name) => name === 'Pressable' || name === 'TouchableOpacity')) return true;
  }
  return false;
}
const areaFolders = [
  'components/posts',
  'components/reels',
  'components/search',
  'components/discover',
  'components/explore',
  'components/profile',
  'components/dm',
  'components/feed',
  'components/comments',
  'components/story',
  'app/(tabs)',
  'app/direct',
  'app/create',
];
for (const folder of areaFolders) {
  const stack = [folder];
  while (stack.length) {
    const dir = stack.pop();
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = `${dir}/${entry.name}`;
      if (entry.isDirectory()) stack.push(full);
      else if (/\.(tsx|jsx)$/.test(entry.name)) {
        const source = read(full);
        assert.ok(!hasRawPressableImport(source), `${full} uses SmartPressable instead of raw RN Pressable`);
      }
    }
  }
}

// Bottom tabs: selection haptic on tab change, light haptic on Create, swipe
// on the bar itself (so it cannot fight a feed, story tray or reel swipe).
const tabBar = read('components/BottomTabBar.tsx');
assert.ok(tabBar.includes('selectionHaptic()'));
assert.ok(/selectionHaptic\(\);\n\s+navigation\.navigate\(name\)/.test(tabBar), 'tab change haptic runs with navigation');
assert.ok(/renderCreate[\s\S]*?onPress=\{\(\) => \{\s*lightHaptic\(\);\s*onPress\(\);/.test(tabBar), 'Create gets a light haptic');
assert.ok(tabBar.includes("item.key === 'create') { lightHaptic(); openCamera(); }"), 'desktop Create gets a light haptic');
assert.ok(tabBar.includes('GestureDetector gesture={tabSwipe}'));
assert.ok(tabBar.includes('Gesture.Pan()') && tabBar.includes('.runOnJS(true)'));
assert.ok(tabBar.includes('.activeOffsetX([-24, 24])') && tabBar.includes('.failOffsetY([-24, 24])'));
assert.ok(tabBar.includes('swipeTab(dx < 0 ? 1 : -1)'));
assert.ok(!read('app/(tabs)/_layout.tsx').includes('GestureDetector'), 'tab layout does not wrap scroll content in a pan gesture');

// Swipe back: root stack enables the gesture for every screen.
const rootLayout = read('app/_layout.tsx');
assert.ok(/gestureEnabled:\s*true/.test(rootLayout));
assert.ok(/fullScreenGestureEnabled:\s*true/.test(rootLayout));

// Double-tap like + haptics (Home post photo/video/carousel and Reels).
const postCard = read('components/posts/PostCard.tsx');
assert.ok(postCard.includes('doubleTapLike') && postCard.includes('onDoubleTapLike={doubleTapLike}'));
assert.ok(postCard.includes('haptic();'), 'post like has a haptic');
const postMedia = read('components/posts/PostMedia.tsx');
assert.ok(postMedia.includes('now - lastTap.current < 300'), 'double tap window is 300 ms');
assert.ok(postMedia.includes('onDoubleTapLike();'));
assert.ok(postMedia.includes('<RNPressable\n          onPress={handleTap}'), 'media surface stays plain, no scale');
const reelFeed = read('components/reels/ReelFeed.tsx');
assert.ok(reelFeed.includes('onDoubleTapLike={() => likeCurrent(item)}'));
assert.ok(/const likeCurrent[\s\S]*?haptic\(\);/.test(reelFeed), 'Reel double tap like has a haptic');
assert.ok(/onLike=\{\(\) => \{\s*haptic\(\);/.test(reelFeed), 'Reel heart has a haptic');
const reelVideo = read('components/reels/ReelVideo.tsx');
assert.ok(reelVideo.includes('<RNPressable\n        onPress={handlePress}'), 'Reel video surface stays plain, no scale');
const postCarousel = read('components/posts/PostCarousel.tsx');
assert.ok(postCarousel.includes('<RNPressable') && !postCarousel.includes('SmartPressable'), 'carousel slide does not scale');
const postVideo = read('components/posts/PostVideoPlayer.tsx');
assert.ok(postVideo.includes('<RNPressable\n        onPress={handlePress}') && postVideo.includes('<RNPressable\n        onPress={seek}'));

// Follow haptics in Home, Reels and Profile.
assert.ok(/const follow = \(\) => \{[\s\S]*?lightHaptic\(\);\n\s*followUser/.test(read('components/posts/PostHeader.tsx')));
assert.ok(/const handleFollow = \(\) => \{[\s\S]*?lightHaptic\(\);\n\s*onFollow\(\);/.test(read('components/reels/ReelInfo.tsx')));
assert.ok(/onFollowPress=\{\(\) => \{\s*if \(!guardRestrictedAction\('follow'\)\) return;\s*lightHaptic\(\);/.test(read('components/profile/ProfileScreen.tsx')));

// Post haptics in Create.
assert.ok(/const post = useCallback\(async \(\) => \{\s*if \(!picked\.length \|\| busy\) return;\s*lightHaptic\(\);/.test(read('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx')));
const camera = read('src/screens/CameraScreen.tsx');
assert.ok(/onCapturePress = \(\) => \{[\s\S]*?lightHaptic\(\);\n\s*runCountdown/.test(camera));
assert.ok(/holdTimer\.current = setTimeout\(\(\) => \{[\s\S]*?lightHaptic\(\);\n\s*runCountdown/.test(camera), 'hold-to-record gets a light haptic');
assert.ok(!camera.includes('activeOpacity'), 'capture button uses press feedback, not activeOpacity');

// Tab changes in Profile and Search.
assert.ok(/if \(!isActive\) selectionHaptic\(\);/.test(read('components/ProfileTabs.tsx')));
assert.ok(/if \(!selected\) selectionHaptic\(\);/.test(read('components/discover/SearchTabs.tsx')));

// Touch targets: small icons get hitSlop / touchSize.
const searchBar = read('components/search/SearchBar.tsx');
assert.ok(searchBar.includes('hitSlop={6}') && searchBar.includes('hitSlop={14}'));
assert.ok(read('components/reels/ReelInfo.tsx').includes('touchSize={32}'), 'Reel follow pill reaches 44 px');
assert.ok(read('components/StoryTray.tsx').includes('touchSize={28}'), 'Story plus badge reaches 44 px');
assert.ok((read('components/dm/ChatHeader.tsx').match(/touchSize=\{38\}/g) || []).length >= 5, 'chat header icons reach 44 px');
assert.ok(read('components/ProfileHeader.tsx').includes('iconButton: { width: 44, height: 44'), 'profile header icons are 44 px');

// Long-press menus + haptics.
assert.ok(tabBar.includes('onLongPress={() => setProfileOpen(true)}') && tabBar.includes('delayLongPress={350}'));
assert.ok(read('components/dm/ThreadRow.tsx').includes('onLongPress'));
assert.ok(read('components/dm/MessageBubble.tsx').includes('lightHaptic();\n            onLongPress(message);'));
assert.ok(read('components/posts/PostMedia.tsx').includes('setAltOpen(true)'), 'post long press opens Alt Text');
assert.ok(reelFeed.includes("setSheet('options')"));

// Pull-to-refresh stays on the feed, Explore, Discover search and requests.
for (const path of [
  'app/(tabs)/home.jsx',
  'components/explore/ExploreGrid.tsx',
  'components/discover/DiscoverSearchScreen.tsx',
  'components/dm/RequestsScreen.tsx',
]) {
  assert.ok(read(path).includes('RefreshControl'), `${path} keeps pull-to-refresh`);
}

// ---- 6. Speed rules --------------------------------------------------------
const suggested = read('components/feed/SuggestedReels.tsx');
assert.ok(/export const SuggestedReels = memo\(function SuggestedReels/.test(suggested), 'Home suggested reels row is memoized');
assert.ok(read('components/posts/FeedPhoto.tsx').includes("attempt === 0 ? 'memory-disk' : 'none'"), 'feed photos use disk+memory cache on the first attempt');
assert.ok(read('components/posts/PostVideoPlayer.tsx').includes('cachePolicy="memory-disk"'), 'feed video posters are cached');
assert.ok(reelVideo.includes('cachePolicy="memory-disk"'), 'reel media is cached');
assert.ok(read('components/dm/Composer.tsx').includes('SmartPressable'), 'Messages controls use the shared pressable');

console.log('smart-touch: all checks passed');
