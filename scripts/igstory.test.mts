// Tests for the Instagram-style story helpers (branch: new-instagram-design).
// Run: npm run test:igstory
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortAgo, storyInsights } from '../components/igstory/storyInsights.ts';
import { canShare, draftToStoryInput } from '../components/igstory/storyComposer.ts';
import { brokenItemAction } from '../components/igstory/brokenItem.ts';
import {
  STORY_PHOTO_DB_MUSIC_MS,
  STORY_PHOTO_MS,
  STORY_VIDEO_MAX_MS,
  resolveStoryDurationMs,
  storyVideoPlayback,
} from '../lib/storyDuration.ts';

const NOW = Date.parse('2027-01-02T10:00:00Z');

test('storyInsights counts views, close friends and likes, newest first', () => {
  const viewers = [
    { id: 'a', username: 'ann', display_name: 'Ann', avatar_url: null, seen_at: '2027-01-02T09:00:00Z', is_close_friend: true },
    { id: 'b', username: 'ben', display_name: 'Ben', avatar_url: null, seen_at: '2027-01-02T09:50:00Z', is_close_friend: false },
  ];
  const likes = [
    { id: 'l1', username: 'ann', display_name: 'Ann', avatar_url: null, emoji: '❤️', reacted_at: '2027-01-02T09:10:00Z' },
  ];
  const data = storyInsights(viewers, likes);
  assert.equal(data.views, 2);
  assert.equal(data.closeFriendViews, 1);
  assert.equal(data.likes, 1);
  assert.equal(data.viewers[0].username, 'ben');
});

test('storyInsights handles no viewers and no likes', () => {
  const data = storyInsights([], []);
  assert.deepEqual([data.views, data.likes, data.closeFriendViews], [0, 0, 0]);
});

test('shortAgo gives now, minutes, hours and days', () => {
  assert.equal(shortAgo('2027-01-02T09:59:40Z', NOW), 'now');
  assert.equal(shortAgo('2027-01-02T09:30:00Z', NOW), '30m');
  assert.equal(shortAgo('2027-01-02T07:00:00Z', NOW), '3h');
  assert.equal(shortAgo('2026-12-30T10:00:00Z', NOW), '3d');
  assert.equal(shortAgo('not a date', NOW), '');
});

test('canShare needs a photo or some text', () => {
  assert.equal(canShare(null), false);
  assert.equal(canShare({ mode: 'photo', imageUri: '', text: 'hi', audience: 'everyone' }), false);
  assert.equal(canShare({ mode: 'photo', imageUri: 'file:///a.jpg', text: '', audience: 'everyone' }), true);
  assert.equal(canShare({ mode: 'text', text: '   ', background: '#000000', audience: 'everyone' }), false);
  assert.equal(canShare({ mode: 'text', text: 'Hello', background: '#000000', audience: 'close_friends' }), true);
});

test('draftToStoryInput builds a 24 hour photo story with a trimmed caption', () => {
  const input = draftToStoryInput({ mode: 'photo', imageUri: 'file:///a.jpg', text: '  Sunset  ', audience: 'close_friends' });
  assert.deepEqual(input, {
    audience: 'close_friends',
    expiresIn: '24h',
    durationMs: 15000,
    kind: 'photo',
    image: 'file:///a.jpg',
    caption: 'Sunset',
  });
});

test('draftToStoryInput builds a text story without a caption field', () => {
  const input = draftToStoryInput({ mode: 'text', text: ' Hi ', background: '#515BD4', audience: 'everyone' });
  assert.equal(input.kind, 'text');
  assert.equal(input.text, 'Hi');
  assert.equal(input.background, '#515BD4');
  assert.equal('caption' in input, false);
});

test('a broken item skips forward unless it is the last one', () => {
  assert.equal(brokenItemAction(0, 3), 'skip');
  assert.equal(brokenItemAction(1, 3), 'skip');
  assert.equal(brokenItemAction(2, 3), 'stay');
  assert.equal(brokenItemAction(0, 1), 'stay');
});

test('story duration: 15s photo, 30s photo with database music, 60s video cap', () => {
  assert.equal(STORY_PHOTO_MS, 15000);
  assert.equal(STORY_PHOTO_DB_MUSIC_MS, 30000);
  assert.equal(STORY_VIDEO_MAX_MS, 60000);
  assert.equal(resolveStoryDurationMs({ kind: 'photo' }), 15000);
  assert.equal(resolveStoryDurationMs({ kind: 'photo', durationMs: 5000 }), 15000);
  assert.equal(resolveStoryDurationMs({ kind: 'text' }), 15000);
  assert.equal(resolveStoryDurationMs({ kind: 'photo', music: { fromDatabase: false, duration: 180 } }), 15000);
  assert.equal(resolveStoryDurationMs({ kind: 'photo', music: { duration: 180 } }), 15000, 'music without the database flag stays 15 seconds');
  assert.equal(resolveStoryDurationMs({ kind: 'photo', music: { fromDatabase: true, duration: 180 } }), 30000);
  assert.equal(resolveStoryDurationMs({ kind: 'photo', durationMs: 5000, music: { fromDatabase: true } }), 30000);
  assert.equal(resolveStoryDurationMs({ kind: 'text', music: { fromDatabase: true } }), 15000);
  assert.equal(resolveStoryDurationMs({ kind: 'video', durationMs: 12000 }), 12000);
  assert.equal(resolveStoryDurationMs({ kind: 'video', durationMs: 90000 }), 60000);
  assert.equal(resolveStoryDurationMs({ kind: 'video', durationMs: 90000, actualDurationMs: 45000 }), 45000);
  assert.equal(resolveStoryDurationMs({ kind: 'video', durationMs: 90000, actualDurationMs: 120000 }), 60000);
  assert.equal(resolveStoryDurationMs({ kind: 'video' }), 60000);
  assert.deepEqual(storyVideoPlayback(6, 12), { progress: 0.5, advance: false });
  assert.deepEqual(storyVideoPlayback(12, 12), { progress: 1, advance: false });
  assert.deepEqual(storyVideoPlayback(30, 90), { progress: 0.5, advance: false });
  assert.equal(storyVideoPlayback(60, 90).advance, true);
  assert.equal(storyVideoPlayback(60, 90).progress, 1);
});
