const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const read = (path) => fs.readFileSync(path, 'utf8');

function load(path, mocks) {
  const js = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', js)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import: ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
}

/* ---- 1. Media size rules: tall vertical videos, photos max 4:5, 16:9 landscape ---- */
const layout = load('lib/layout.ts', {
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) },
  '@/lib/layoutViewport': { useLayoutDimensions: () => ({ width: 412, height: 915 }) },
});
assert.ok(layout.FEED_VERTICAL_VIDEO_SCREEN_RATIO >= 0.75 && layout.FEED_VERTICAL_VIDEO_SCREEN_RATIO <= 0.8, 'the tall video cap sits in the 75-80% band');
assert.equal(layout.mediaAspectRatio(1080, 1920), 0.8, 'tall photos stop at 4:5');
assert.equal(layout.mediaAspectRatio(1920, 1080), 16 / 9, 'landscape photos use 16:9');
assert.equal(layout.mediaAspectRatio(3000, 1000), 16 / 9, 'very wide media stops at 16:9');

const tallVideo = layout.feedMediaHeight({ type: 'video', width: 1080, height: 1920 }, 412, 915);
assert.equal(tallVideo, Math.round(915 * layout.FEED_VERTICAL_VIDEO_SCREEN_RATIO), 'a 9:16 video stops at the screen-height cap');
assert.ok(tallVideo / 915 >= 0.75 && tallVideo / 915 <= 0.8, 'a vertical video is about 75-80% of the screen height');
assert.ok(tallVideo > Math.round(412 / 0.8), 'a vertical video is taller than a 4:5 photo box');
assert.equal(layout.feedMediaHeight({ type: 'video', width: 1080, height: 1350 }, 412, 915), tallVideo, 'a 4:5 vertical video still fills the tall box');
assert.equal(layout.feedMediaHeight({ type: 'video' }, 412, 915), tallVideo, 'a vertical video without dimensions fills the tall box');
assert.equal(layout.feedMediaHeight({ type: 'video', width: 1920, height: 1080 }, 412, 915), Math.round(412 / (16 / 9)), 'a landscape video keeps a 16:9 box');
assert.equal(layout.feedMediaHeight({ type: 'video', width: 1080, height: 1080 }, 412, 915), 412, 'a square video stays square');
assert.equal(layout.feedMediaHeight({ type: 'image', width: 1080, height: 1920 }, 412, 915), Math.round(412 / 0.8), 'a tall photo stops at 4:5, not 9:16');
assert.equal(layout.feedMediaHeight({ type: 'image', width: 1920, height: 1080 }, 412, 915), Math.round(412 / (16 / 9)), 'a landscape photo uses 16:9');
assert.equal(layout.feedMediaHeight({ type: 'image' }, 412, 915), Math.round(412 / 0.8), 'a photo without dimensions uses 4:5');
const smallPhone = layout.feedMediaHeight({ type: 'video', width: 720, height: 1280 }, 360, 640);
assert.ok(smallPhone / 640 >= 0.75 && smallPhone / 640 <= 0.8, 'small phones also cap the tall video at about 75-80%');

/* ---- 2. Real post cards: full-width tall video, overlay gradient header, actions under video ---- */
const postMedia = read('components/posts/PostMedia.tsx');
assert.match(postMedia, /const \{ mediaWidth: defaultMediaWidth, height: windowHeight \} = useLayout\(\);/, 'PostMedia reads the window height');
assert.match(postMedia, /const height = feedMediaHeight\(single, mediaWidth, windowHeight\);/, 'PostMedia uses the feed media size rule');
assert.match(postMedia, /<View style=\{\{ width: mediaWidth, height, maxWidth: '100%' \}\}>/, 'the media box is its own computed size, full width on phones');
assert.ok(!postMedia.includes('aspectRatio: ratio'), 'the old clamped 4:5 box no longer overrides the tall video size');
assert.match(postMedia, /width=\{mediaWidth\}\n\s+height=\{height\}/, 'the single video player gets the tall box');
assert.match(postMedia, /width=\{mediaWidth\}\n\s+height=\{height\}\n\s+active=\{active\}/, 'the carousel gets the tall box of its first slide');

const postCarousel = read('components/posts/PostCarousel.tsx');
assert.ok(!postCarousel.includes('mediaAspectRatio'), 'carousel slides no longer recompute their own ratio');
assert.ok(!postCarousel.includes('slideHeight'), 'video slides fill the carousel box');
assert.match(postCarousel, /width=\{width\}\n\s+height=\{height\}/, 'carousel video slides share the first-item box');

const postCard = read('components/posts/PostCard.tsx');
assert.ok(!postCard.includes('showVideoHeaderOverlay'), 'every video post overlays its header; the setting no longer removes it');
assert.match(postCard, /const headerOverVideo =\s*isVideo &&\s*post\.media\.length > 0 &&\s*post\.media\.every\(\(item\) => item\.type === 'video'\);/, 'video posts always use the overlay header');
assert.match(postCard, /<PostMedia[\s\S]*?\/>\s*\{headerOverVideo \? \(\s*<PostHeader\s+overlay/, 'the header draws on top of the video');
assert.match(postCard, /<PostActionBar[\s\S]*?\/>\s*<PostLikes/, 'the action row sits directly under the video');
assert.match(postCard, /<PostCaption[\s\S]*?\/>\s*\{[\s\S]*?<PostCommentsPreview/, 'caption and comments stay under the actions');

const postHeader = read('components/posts/PostHeader.tsx');
assert.match(postHeader, /import \{ LinearGradient \} from 'expo-linear-gradient';/, 'the overlay uses a real gradient');
assert.match(postHeader, /const OVERLAY_GRADIENT = \['rgba\(0,0,0,0\.72\)', 'rgba\(0,0,0,0\.34\)', 'rgba\(0,0,0,0\)'\] as const;/, 'the overlay fades from dark to transparent');
assert.match(postHeader, /<LinearGradient\s+pointerEvents="none"\s+colors=\{OVERLAY_GRADIENT\}[\s\S]*?style=\{styles\.headerGradient\}/, 'the gradient sits behind the header content');
assert.ok(!postHeader.includes("backgroundColor: 'rgba(0,0,0,0.22)'"), 'the flat grey band is gone');
assert.match(postHeader, /const primaryColor = overlay \? theme\.overlayText : theme\.text;/, 'the overlay username is white');
assert.match(postHeader, /styles\.username,\s*overlay \? styles\.usernameOverlay : null,\s*\{ color: primaryColor \}/, 'the overlay username keeps its white foreground');
assert.match(postHeader, /usernameName: \{ fontFamily: fonts2026\.feedSemiBold, fontWeight: '600' \}/, 'account names use the requested semibold font');
assert.match(postHeader, /const audioId = post\.audio\?\.id \?\? `audio-original-\$\{post\.author\.username\}`;/, 'the audio line keeps an audio_id fallback');
assert.match(postHeader, /styles\.nameRow[\s\S]*?post\.location \?[\s\S]*?onPress=\{openAudio\}[\s\S]*?Open audio \$\{audioLine\}[\s\S]*?\{audioLine\}/, 'the audio line remains below the username and location');
assert.match(postHeader, /router\.push\(`\/reels\/audio\/\$\{encodeURIComponent\(audioId\)\}`/, 'tapping the audio line opens the Audio page');
assert.match(postHeader, /accessibilityLabel=\{isFollowing \? `Following \$\{post\.author\.username\}` : isRequested \? `Follow request sent to \$\{post\.author\.username\}` : `Follow \$\{post\.author\.username\}`\}/, 'Follow stays a tappable header button');
assert.match(postHeader, /accessibilityLabel="More options"/, 'the three-dot menu stays a tappable header button');

const muteButton = read('components/posts/MuteButton.tsx');
assert.match(muteButton, /right: 6,\s*bottom: 18,/, 'the mute button sits bottom-right, above the progress strip');

const postVideo = read('components/posts/PostVideoPlayer.tsx');
assert.match(postVideo, /contentFit="cover"/, 'the video fills its box by centre cropping, with no bars or stretch');
assert.match(postVideo, /style=\{\{ width, height, backgroundColor: '#000000' \}\}/, 'the player fills the full media width');
assert.match(postVideo, /<MuteButton[\s\S]*?muted=\{isMutedGlobal\}[\s\S]*?onPress=\{toggleMute\}/, 'the mute button is on the video');
const openCalls = postVideo.match(/prepareFeedReelOpen\(\);\s*router\.push\(`\/reel\//g) || [];
assert.equal(openCalls.length, 3, 'tap, AI tap and Watch more open the Reel through the feed hand-off');
assert.match(postVideo, /if \(openReelOnTap && postId\) \{\s*prepareFeedReelOpen\(\);\s*router\.push\(`\/reel\/\$\{encodeURIComponent\(postId\)\}` as never\);/, 'a tap opens the Reel without waiting for the double-tap window on AI clips');

/* ---- 3. AI character video cards use the same tall box and overlay header ---- */
const aiCard = read('components/feed/AiCharacterPostCard.tsx');
assert.match(aiCard, /isVisible\?: boolean;/, 'the AI card takes the feed visibility flag');
assert.match(aiCard, /const active = isVisible;/, 'an AI video plays only while its card is visible');
assert.match(aiCard, /<AiCharacterVideo uri=\{cover\} style=\{StyleSheet\.absoluteFill\} active=\{active\} muted=\{isMutedGlobal\} \/>/, 'the AI player follows the visibility flag');
assert.match(aiCard, /const videoHeight = feedMediaHeight\(\{ type: 'video', width: sourceWidth, height: sourceHeight \}, slideWidth, windowHeight\);/, 'AI videos use the same feed video size rule');
assert.match(aiCard, /style=\{\[styles\.mediaBox, \{ height: videoHeight, backgroundColor: '#000000' \}\]\}/, 'the AI video box is tall and full width');
assert.match(aiCard, /const photoRatio = mediaAspectRatio\(sourceWidth, sourceHeight\);/, 'AI photos use the photo ratio, not 9:16');
assert.match(aiCard, /style=\{\[styles\.mediaBox, \{ aspectRatio: photoRatio, backgroundColor: theme\.skeleton \}\]\}/, 'AI photos stop at 4:5 / 16:9');
assert.ok(!aiCard.includes('aspectRatio: 4 / 5'), 'AI media is no longer locked to 4:5, including videos');
assert.match(aiCard, /prepareFeedReelOpen\(\);\s*router\.push\(`\/reel\/\$\{encodeURIComponent\(post\.id\)\}` as never\);/, 'tapping an AI video opens the full-screen Reel');
assert.match(aiCard, /<MuteButton muted=\{isMutedGlobal\} onPress=\{toggleMute\} label=\{isMutedGlobal \? 'Turn sound on' : 'Turn sound off'\} \/>/, 'the AI mute button stays on the video');
assert.match(aiCard, /<Pressable\s+onPress=\{openReel\}\s+style=\{StyleSheet\.absoluteFill\}[\s\S]*?\{header\}[\s\S]*?<MuteButton/, 'the header and mute button draw above the Reel tap layer');

/* ---- 4. Home wiring: visibility, scroll hand-off and one playing video ---- */
const home = read('app/(tabs)/home.jsx');
assert.match(home, /<AiCharacterPostCard\s+post=\{item\.post\}\s+author=\{item\.author\}\s+isVisible=\{visibleId === item\.id\}/, 'Home passes visibility to AI cards');
  assert.match(home, /<PostCard\s+post=\{item\.post\}[\s\S]{0,180}?isVisible=\{visibleId === item\.id\}/, 'Home passes visibility to real post cards');
assert.match(home, /<NativeAdCard[\s\S]{0,120}?active=\{visibleId === item\.id\}/, 'Home passes visibility to advert cards');
const nativeAd = read('components/ads/NativeAdCard.tsx');
assert.match(nativeAd, /useEvent\(player, 'statusChange'/, 'the advert player follows its loading status');
assert.match(nativeAd, /if \(status === 'readyToPlay'\) player\.play\(\);/, 'an advert video starts when the first frame is ready');
assert.match(home, /const \{ visibleId, onViewableItemsChanged, viewabilityConfig \} = useVideoVisibility\(\);/, 'Home keeps the video visibility hook');
const hook = read('lib/hooks/useVideoVisibility.ts');
assert.match(hook, /viewAreaCoveragePercentThreshold: 60,/, 'a post plays when it covers most of the feed viewport');
assert.match(hook, /minimumViewTime: 100,/, 'fast flicks do not start a video');
assert.ok(!hook.includes('itemVisiblePercentThreshold'), 'tall cards are measured by viewport coverage, not item height');
assert.match(hook, /const first = viewableItems\.length > 0 \? viewableItems\[0\]\.item\?\.id : null;/, 'only one visible post id owns playback');
assert.match(hook, /const playing = focused\.current && appActive\.current \? next : null;/, 'videos stop when Home loses focus or the app goes to background');

const feedReelOpen = read('lib/feedReelOpen.ts');
assert.match(feedReelOpen, /preserveHomeFeedOnReturn\(\);/, 'opening a feed video keeps Home posts and scroll offset');
assert.ok(!feedReelOpen.includes('useReelsStore.getState().setMuted'), 'opening a Reel does not force the feed mute choice onto it');
assert.ok(!read('store/reelsStore.ts').includes('muted: typeof saved.muted'), 'Reels start a new launch with sound on');

const reelFeed = read('components/reels/ReelFeed.tsx');
assert.match(reelFeed, /useFeedVideoStore\.getState\(\)\.setMuted\(useReelsStore\.getState\(\)\.muted\);/, 'Back from the Reel keeps the mute choice for the feed video');
assert.match(reelFeed, /showTabBar = false/, 'the Reel opened from a post hides the bottom navigation');
assert.match(reelFeed, /pagingEnabled/, 'swiping moves one full reel at a time');
assert.match(reelFeed, /const frameWidth = Math\.min\(width, Math\.round\(\(pageHeight \* 9\) \/ 16\)\);/, 'the Reel fills the 9:16 frame edge to edge on phones');
assert.match(home, /if \(shouldPreserveHomeFeed\(\)\) \{[\s\S]{0,420}scrollToOffset\(\{ offset, animated: false \}\)/, 'Home restores its exact scroll offset on return');

const feedVideoStore = read('store/feedVideoStore.ts');
assert.ok(!feedVideoStore.includes('showVideoHeaderOverlay'), 'the old white-header toggle is gone');
assert.ok(!read('app/settings/video.tsx').includes('showVideoHeaderOverlay'), 'Video settings no longer offer a white header bar');

console.log('Home video feed layout, overlay header, Reel hand-off and visibility checks passed');
