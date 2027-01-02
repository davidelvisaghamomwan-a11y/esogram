// Targeted check for the Story viewer: User A (3 slides) and User B (2 slides).
// Moves are checked on the real grouped queue; device-only behaviour (hold,
// focus pause, playback) is checked by its wiring in the viewer source.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { orderStoryQueue } from '../lib/storyNavigation.ts';
import { swipeNextUser, swipePreviousUser, tapNext, tapPrevious } from '../lib/storyViewerNav.ts';

const now = Date.parse('2026-12-26T12:00:00Z');
const at = (hoursAgo) => new Date(now - hoursAgo * 3600000).toISOString();
const storiesByUser = {
  alice: [{ id: 'A1', createdAt: at(9) }, { id: 'A2', createdAt: at(8) }, { id: 'A3', createdAt: at(7) }],
  bob: [{ id: 'B1', createdAt: at(6) }, { id: 'B2', createdAt: at(5) }],
};
const queue = orderStoryQueue(storiesByUser, { me: 'me', following: ['alice', 'bob'], seen: {}, now });
const ids = queue.map((entry) => entry.story.id);
const at2 = (move) => (move.kind === 'slide' ? ids[move.index] : move.kind);

test('the queue keeps each person\'s slides together, oldest first', () => {
  assert.deepEqual(ids, ['A1', 'A2', 'A3', 'B1', 'B2']);
});

test('tap right walks A1 to A2 to A3 to B1 to B2, then closes', () => {
  let index = 0;
  const seen = [ids[index]];
  for (let step = 0; step < 4; step += 1) {
    const move = tapNext(queue, index);
    assert.equal(move.kind, 'slide');
    index = move.index;
    seen.push(ids[index]);
  }
  assert.deepEqual(seen, ['A1', 'A2', 'A3', 'B1', 'B2']);
  assert.equal(at2(tapNext(queue, index)), 'close');
});

test('automatic advance uses the same move as tap right, with no tap', () => {
  for (let index = 0; index < ids.length - 1; index += 1) {
    assert.deepEqual(tapNext(queue, index), { kind: 'slide', index: index + 1 });
  }
  assert.equal(at2(tapNext(queue, ids.length - 1)), 'close');
});

test('tap left from B1 goes to A3; tap left on the first slide restarts it', () => {
  assert.equal(at2(tapPrevious(queue, 3)), 'A3');
  assert.equal(at2(tapPrevious(queue, 0)), 'restart');
});

test('swipe left from A goes to B1; swipe right from B returns to the slide last shown for A', () => {
  assert.equal(at2(swipeNextUser(queue, 0)), 'B1');
  assert.equal(at2(swipeNextUser(queue, 1)), 'B1');
  assert.equal(at2(swipePreviousUser(queue, 3)), 'A3');
  assert.equal(at2(swipePreviousUser(queue, 4)), 'A3');
  assert.equal(at2(swipePreviousUser(queue, 3, 1)), 'A2');
});

test('tap left onto the previous person returns to the slide last shown there', () => {
  assert.equal(at2(tapPrevious(queue, 3, 1)), 'A2');
  assert.equal(at2(tapPrevious(queue, 3)), 'A3');
});

test('the last slide of the last person closes the viewer from every move', () => {
  assert.equal(at2(swipeNextUser(queue, 4)), 'close');
  assert.equal(at2(tapNext(queue, 4)), 'close');
});

test('a tap right on the last slide of a person opens the next person at their first unseen slide', () => {
  const partial = [
    { owner: 'alice', seen: true },
    { owner: 'alice', seen: true },
    { owner: 'bob', seen: true },
    { owner: 'bob', seen: false },
    { owner: 'bob', seen: false },
  ];
  assert.deepEqual(tapNext(partial, 1), { kind: 'slide', index: 3 });
  assert.deepEqual(tapNext(partial, 0), { kind: 'slide', index: 1 });
  const allSeen = [
    { owner: 'alice', seen: false },
    { owner: 'bob', seen: true },
    { owner: 'bob', seen: true },
  ];
  assert.deepEqual(tapNext(allSeen, 0), { kind: 'slide', index: 1 });
});

const viewer = fs.readFileSync('app/story/[username].tsx', 'utf8');
const media = fs.readFileSync('components/story/StoryMedia.tsx', 'utf8');

test('tap zones split 30 / 70 and a hold starts after 180 ms', () => {
  assert.match(viewer, /tapLeft: \{\s*flex: 0\.3,/);
  assert.match(viewer, /tapRight: \{\s*flex: 0\.7,/);
  assert.equal((viewer.match(/delayLongPress=\{180\}/g) || []).length, 2);
});

test('hold pauses the slide and hides the header and footer until release', () => {
  assert.match(viewer, /const isPaused = paused \|\| holding;/);
  assert.match(viewer, /onLongPress=\{\(\) => \{\s*held\.current = true;\s*setHolding\(true\);/);
  assert.match(viewer, /onPressOut=\{\(\) => \{\s*if \(held\.current\) setHolding\(false\);/);
  assert.ok(viewer.includes('holding ? styles.chromeHidden : null'), 'the header and footer hide while holding');
  assert.match(viewer, /!mediaReady\) return;/, 'the timer waits until media is loaded');
});

test('reply typing and the menu or share sheet pause the timer and playback', () => {
  assert.match(viewer, /onFocus=\{\(\) => setPaused\(true\)\}/);
  assert.match(viewer, /onBlur=\{\(\) => setPaused\(false\)\}/);
  assert.match(viewer, /moreOpen \|\| viewersOpen \|\| shareOpen/);
});

test('a slide is marked seen when it displays or is skipped past, and the ring needs every slide seen', () => {
  assert.match(viewer, /const markStorySeen = \(entry[\s\S]*?markSeen\(entry\.story\.id\);/);
  assert.match(viewer, /const markOwnerPastSeen = \(\) => \{[\s\S]*?ownerEnd\(queue, queueIndex\)[\s\S]*?markStorySeen\(queue\[at\], true\);/);
  assert.ok(!viewer.includes('markSeen(story.id)'), 'no timer marks the story seen before it finishes');
  const home = fs.readFileSync('app/(tabs)/home.jsx', 'utf8');
  assert.match(home, /seen: visible\.every\(\(story\) => Boolean\(seenStories\[story\.id\]/);
});

test('the viewer walks the full tray queue and turns like a cube between people', () => {
  assert.ok(viewer.includes('return [...own, ...followed];'), 'the viewer queue is the full tray queue');
  assert.ok(!viewer.includes('entry.owner === openedOwner'), 'the viewer does not stop at one person');
  assert.ok(viewer.includes('turnTo(move, direction, () => setQueueIndex(move.index))'), 'another person turns the page');
  assert.ok(viewer.includes('translateX: currentX') && viewer.includes('turn.interpolate'), 'the next person slides in sideways');
  assert.ok(viewer.includes('rotateY: currentRotateY'), 'the current page turns on its Y axis');
  assert.ok(viewer.includes('rotateY: neighborRotateY'), 'the other page turns on its Y axis');
  assert.ok(viewer.includes('perspective: cubePerspective'), 'the cube turn uses depth');
  assert.ok(viewer.includes('styles.cubeShade'), 'a soft shadow follows the cube turn');
  assert.ok(viewer.includes('TURN_MS = 320'), 'a tap or auto-advance turn takes 320 ms');
  assert.ok(viewer.includes('closeScale'), 'swipe down shrinks the story back toward the tray');
  assert.ok(viewer.includes('storyOpenOrigin'), 'the close shrinks toward the ring that opened the story');
  assert.ok(viewer.includes('openingFromTray ? 0.16 : 1'), 'a tray tap starts the story small on that ring');
  assert.ok(viewer.includes('cardLifted || dismissing ? styles.screenClear'), 'home shows behind the opening and closing card');
  assert.ok(viewer.includes('swipePreviousUser(queue, queueIndex, resumeIndexFor(previousOwner))'), 'a drag back shows the slide last left on that person');
  assert.ok(viewer.includes('Easing.out(Easing.cubic)'), 'the slide slows into place');
  assert.ok(viewer.includes('setNeighbor(') && viewer.includes('neighborX'), 'both pages show side by side during the change');
  assert.ok(viewer.includes('function StoryPage('), 'one page component is drawn twice for the slide');
  assert.ok(viewer.includes('damping: 28, stiffness: 110, mass: 1.2'), 'a swipe settles with a damped spring');
  assert.ok(viewer.includes('clampVelocity'), 'a fling speed is clamped');
  assert.ok(viewer.includes('useNativeDriver: true'), 'the slide runs on the UI thread');
  assert.ok(!viewer.includes('setQueueIndex(move.index);\n      turn'), 'same-person slide changes are a cut, not a turn');
  assert.ok(viewer.includes('ownerStart(queue, queueIndex)'), 'the previous person slide is preloaded');
});

test('video progress follows the player, and a failed or unfinished clip cannot close the viewer', () => {
  assert.match(viewer, /onMediaProgress=\{\(positionMs, durationMs\) => \{ if \(durationMs > 0\) setProgress/);
  assert.match(viewer, /onMediaEnded=\{\(\) => \{ if \(mediaReady\) nextRef\.current\(\); \}\}/);
  assert.doesNotMatch(viewer, /setTimeout\(\(\) => nextRef\.current\(\), 2000\)/);
  assert.match(viewer, /if \(queueIndex < 0 \|\| queueIndex >= queue\.length \|\| !queue\[queueIndex\]\) return;/);
  assert.match(media, /addListener\('playToEnd'/);
  assert.match(media, /duration < 0\.25/);
  assert.match(media, /never mount|null source|real clip URL/);
  assert.match(media, /addListener\('timeUpdate'/);
});

test('nearby slides stay mounted so the next story can start without the loading frame', () => {
  assert.match(viewer, /warmStories=\{warmStories\}/);
  assert.match(viewer, /styles\.warmHidden/);
  assert.match(viewer, /key=\{item\.id\}/);
  assert.match(viewer, /active=\{current\}/);
  assert.doesNotMatch(viewer, /holdingPrevious/);
  assert.match(media, /becameActive/);
  assert.match(media, /cachedStorySource/);
  assert.match(media, /useCaching: true/);
  assert.match(media, /A slow clip is still loading/);
  assert.doesNotMatch(media, /setStatus\('error'\);\s*callbacks\.current\.onError\?\.\(\);\s*\}, 12000\)/);
  assert.match(viewer, /readyToken === story\?\.id/);
  assert.match(viewer, /fetchUserStories\(raw\)/);
  assert.doesNotMatch(viewer, /if \(direct \|\| stories\.length\) return;/);
});

test('the next slide is prefetched, and the sound choice is kept for the session', () => {
  assert.match(viewer, /Image\.prefetch\(uri\)/);
  assert.match(viewer, /let sessionMuted: boolean \| null = null;/);
  assert.match(viewer, /onPress=\{toggleMute\}/);
});
