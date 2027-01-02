import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const viewer = fs.readFileSync('app/story-v2/[username].tsx', 'utf8');
const canonicalRoute = fs.readFileSync('app/story/[username].tsx', 'utf8');

test('the canonical story route now delegates to V2 while the old viewer remains available for rollback', () => {
  assert.match(canonicalRoute, /story-v2/);
  assert.ok(fs.existsSync('app/story-legacy/[username].tsx'));
});

test('V2 is a separate route and does not import the legacy viewer navigation', () => {
  assert.ok(viewer.includes('orderStoryQueue'));
  assert.ok(!viewer.includes('storyViewerNav'));
  assert.ok(!viewer.includes('tapNext'));
  assert.ok(!viewer.includes('tapPrevious'));
});

test('photo timing starts only after media is ready and the screen is focused', () => {
  assert.match(viewer, /if \(!story \|\| !ready \|\| !focused \|\| !appActive \|\| paused \|\| failed/);
  assert.match(viewer, /elapsed\.current \+= Math\.max\(0, now - lastTick\.current\)/);
  assert.match(viewer, /if \(elapsed\.current >= durationMs\) nextStory\(\)/);
});

test('text stories become ready without waiting for a media callback', () => {
  assert.match(viewer, /if \(story\?\.kind === 'text'\) setReady\(true\)/);
});

test('story seen state is written only after first-frame readiness', () => {
  assert.match(viewer, /if \(story && ready && readyGeneration\.current !== generation\.current\)/);
  assert.ok(!viewer.includes('markSeen(story.id);\n  const'));
});

test('queue order is frozen during playback and refreshed after hydration or route changes', () => {
  assert.match(viewer, /const seenSnapshot = useRef\(seen\)/);
  assert.match(viewer, /storyStatus === 'ready' && !queueStarted\.current/);
  assert.match(viewer, /seen: seenAtOpen/);
  assert.doesNotMatch(viewer.slice(viewer.indexOf('const queue = useMemo'), viewer.indexOf('const initialIndex')), /\], \[storiesByUser, me, following, seen\]\)/);
});

test('follow, block, mute, private-account, and close-friends visibility gates are applied', () => {
  assert.match(viewer, /followingHydrated \? orderStoryQueue/);
  assert.match(viewer, /blockedEntries\.some/);
  assert.match(viewer, /blockedByOthers\.includes/);
  assert.match(viewer, /row\.muteStory/);
  assert.match(viewer, /canSeeCloseFriendsContent/);
});

test('tap navigation and user swipes have independent handlers', () => {
  assert.match(viewer, /onPress=\{previousStory\}/);
  assert.match(viewer, /onPress=\{nextStory\}/);
  assert.match(viewer, /Math\.abs\(gesture\.dx\) > 70/);
  assert.match(viewer, /gesture\.dy > 90/);
});

test('editor-authored music, filters, drawings, text layers, and interactive stickers remain visible', () => {
  assert.match(viewer, /<StorySoundtrack/);
  assert.match(viewer, /<FilterOverlay params=\{storyParams\}/);
  assert.match(viewer, /story\.drawings\?\.map/);
  assert.match(viewer, /<StoryText layer=\{layer\}/);
  assert.match(viewer, /<StoryStickerView/);
});

test('playback pause reasons compose across hold, reply, sticker input, manual pause, and app background', () => {
  assert.match(viewer, /const \[pauseReasons, setPauseReasons\]/);
  assert.match(viewer, /const setPauseReason = useCallback/);
  assert.match(viewer, /setPauseReason\('hold', true\)/);
  assert.match(viewer, /setPauseReason\('reply', true\)/);
  assert.match(viewer, /setPauseReason\('sticker-answer', value\)/);
  assert.match(viewer, /setPauseReason\('app-background', !active\)/);
  assert.match(viewer, /paused=\{!focused \|\| !appActive \|\| paused \|\| !ready\}/);
});

test('reply, reaction, share, and privacy-aware controls are present', () => {
  assert.match(viewer, /sendStoryReply\(story\.id, text\)/);
  assert.match(viewer, /toggleLike\(story\.id\)/);
  assert.match(viewer, /Share\.share/);
  assert.match(viewer, /story\.replyPrivacy !== 'off'/);
});

test('video duration follows the player but retains the shared 60-second cap', () => {
  assert.match(viewer, /storyPlaybackDuration\(story, videoDurationMs \|\| null\)/);
  assert.match(viewer, /const effectiveDuration = storyPlaybackDuration\(story, actualDurationMs\)/);
  assert.match(viewer, /positionMs >= effectiveDuration\) nextStory\(\)/);
});

test('media callbacks from an older slide generation are ignored', () => {
  assert.match(viewer, /generation\.current !== activeGeneration/);
  assert.match(viewer, /generation\.current === activeGeneration && ready/);
  assert.match(viewer, /key=\{`\$\{story\.id\}:\$\{generation\.current\}`\}/);
});

test('media failure displays an error and does not advance or close the viewer', () => {
  assert.match(viewer, /onError=\{\(\) => \{ if \(generation\.current === activeGeneration\) setFailed\(true\); \}\}/);
  assert.match(viewer, /This story could not load/);
  assert.doesNotMatch(viewer, /onError=\{\(\) => \{[^}]*nextStory/);
});

test('stickers and text layers remain interactive above the navigation tap zones', () => {
  const tapZones = viewer.indexOf('style={styles.tapZones}');
  const sticker = viewer.indexOf('<StoryStickerView');
  assert.ok(tapZones >= 0 && sticker > tapZones);
  assert.match(viewer, /<StoryText layer=\{layer\}/);
});
