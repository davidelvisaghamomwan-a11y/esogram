import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { isStoryLive, orderStoryQueue, orderStoryTray } from '../lib/storyNavigation.ts';

const now = Date.parse('2026-12-25T12:00:00Z');
const at = (hoursAgo) => new Date(now - hoursAgo * 3600000).toISOString();
const entry = (username, id, hoursAgo, extra = {}) => ({
  id,
  author: { username },
  createdAt: at(hoursAgo),
  expiresAt: new Date(now - hoursAgo * 3600000 + 86400000).toISOString(),
  seen: false,
  isMine: false,
  audience: 'everyone',
  ...extra,
});

test('viewer queue shows only followed users: unseen oldest to newest, then seen oldest to newest', () => {
  const storiesByUser = {
    me: [{ id: 'own-story', createdAt: at(0.5) }],
    oldest_follow: [{ id: 'old-20h', createdAt: at(20) }],
    newer_follow: [{ id: 'new-after-register', createdAt: at(1 / 60) }],
    seen_follow: [
      { id: 'seen-newer', createdAt: at(2), remoteId: 'remote-seen-newer' },
      { id: 'seen-older', createdAt: at(10) },
    ],
    stranger: [{ id: 'stranger-story', createdAt: at(18) }],
  };
  const options = {
    me: 'me',
    following: ['oldest_follow', 'newer_follow', 'seen_follow'],
    seen: { 'remote-seen-newer': true, 'seen-older': true },
    now,
  };
  const queue = orderStoryQueue(storiesByUser, options);
  assert.deepEqual(
    queue.map((item) => item.story.id),
    ['old-20h', 'new-after-register', 'seen-older', 'seen-newer'],
    'unseen stories go oldest first, then seen stories oldest first'
  );
  assert.ok(queue.every((item) => item.owner !== 'stranger'), 'non-followed stories never enter the queue');
  assert.ok(queue.every((item) => item.owner !== 'me'), 'own stories are handled separately');

  // A new account sees the 20-hour-old followed story before a newer story,
  // because story time decides the order, not registration time.
  assert.equal(queue[0].owner, 'oldest_follow');
  assert.equal(queue[0].story.id, 'old-20h');

  // Once the first story plays, the next open puts it behind remaining unseen stories.
  const afterPlay = orderStoryQueue(storiesByUser, {
    ...options,
    seen: { ...options.seen, 'old-20h': true },
  });
  assert.deepEqual(
    afterPlay.map((item) => item.story.id),
    ['new-after-register', 'old-20h', 'seen-older', 'seen-newer']
  );
});

test('viewer queue keeps a fixed session order before the story is marked seen', () => {
  const storiesByUser = {
    a: [{ id: 'a-old', createdAt: at(20) }],
    b: [{ id: 'b-new', createdAt: at(1 / 60) }],
    c: [{ id: 'c-seen', createdAt: at(5) }],
  };
  const seen = { 'c-seen': true };
  const firstOpen = orderStoryQueue(storiesByUser, { me: 'me', following: ['a', 'b', 'c'], seen, now });
  assert.deepEqual(firstOpen.map((item) => item.story.id), ['a-old', 'b-new', 'c-seen']);
  const nextOpenAfterA = orderStoryQueue(storiesByUser, {
    me: 'me', following: ['a', 'b', 'c'], seen: { ...seen, 'a-old': true }, now,
  });
  assert.deepEqual(nextOpenAfterA.map((item) => item.story.id), ['b-new', 'a-old', 'c-seen']);
});

test('Home ring order matches the viewer queue: followed only, oldest unseen ring first', () => {
  const tray = orderStoryTray(
    [
      entry('me', 'mine', 0.5, { isMine: true }),
      entry('stranger', 'stranger-ring', 1),
      entry('older_follow', 'older-ring', 20),
      entry('newer_follow', 'newer-ring', 1 / 60),
      entry('seen_follow', 'seen-ring', 4, { seen: true }),
    ],
    {
      me: 'me',
      following: ['older_follow', 'newer_follow', 'seen_follow'],
      muted: [],
      now,
    }
  );
  assert.deepEqual(
    tray.map((item) => item.author.username),
    ['me', 'older_follow', 'newer_follow', 'seen_follow'],
    'own first, then unseen oldest first, then seen oldest first; stranger removed'
  );
});

test('Home ring liveness uses the latest story; orderAt only orders the ring', () => {
  const nowMs = now;
  const ring = {
    ...entry('newer_live', 'live-ring', 24.5, { seen: false }),
    createdAt: at(1),
    expiresAt: new Date(nowMs - 3600000 + 86400000).toISOString(),
    orderAt: at(23.9),
  };
  const olderOrder = entry('older_order', 'older-ring', 2, { seen: false, orderAt: at(20) });
  assert.equal(isStoryLive(ring, nowMs), true, 'old orderAt must not expire a ring with a live latest story');
  const tray = orderStoryTray([ring, olderOrder], {
    me: 'me',
    following: ['newer_live', 'older_order'],
    now: nowMs,
  });
  assert.deepEqual(tray.map((item) => item.id), ['live-ring', 'older-ring'], 'ring order still uses orderAt');
  const stale = { ...ring, createdAt: at(25), expiresAt: new Date(nowMs - 25 * 3600000 + 86400000).toISOString() };
  assert.equal(isStoryLive(stale, nowMs), false, 'ring expires when the latest story reaches 24 hours');
  const home = fs.readFileSync('app/(tabs)/home.jsx', 'utf8');
  assert.ok(home.includes('createdAt: latest.createdAt'), 'ring liveness uses the latest story time');
  assert.ok(home.includes('orderAt: orderAnchor.createdAt'), 'ring order uses a separate anchor time');
});

test('viewer marks only the current story after it plays, and blocks non-followed stories', () => {
  const source = fs.readFileSync('app/story/[username].tsx', 'utf8');
  assert.ok(source.includes('orderStoryQueue('));
  assert.ok(source.includes('isEligible: storyAllowed'));
  assert.ok(source.includes('if (name !== me && !following.includes(name)) {'));
  assert.ok(source.includes('if (owner && owner !== me && followingHydrated && !following.includes(owner))'));
  assert.ok(!source.includes('markOwnerSeen'), 'closing or finishing a ring must not mark unplayed stories seen');
  assert.ok(!source.includes('finishOwner'), 'finishing a ring must not mark every story seen');
  assert.match(source, /const markStorySeen = \(entry[\s\S]{0,320}markSeen\(entry\.story\.id\);/);
  assert.ok(!source.includes('markSeen(story.id)'), 'a story is not marked seen by a quick timer');
  assert.ok(source.includes('tapNext(queue, queueIndex)'), 'tap right and auto-advance share one move');
  assert.ok(source.includes('tapPrevious(queue, queueIndex, resume)'), 'tap left shares one move');
  assert.ok(source.includes('setQueueIndex(move.index)'));
  assert.ok(!source.includes('useState<string | null>(null)'), 'no separate owner cache order');
});
