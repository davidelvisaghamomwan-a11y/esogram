// A clip that fails to load keeps its poster and retries quietly: no error
// text, no Retry button, at most three automatic reloads per attempt.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('feed video never writes an error or a Retry button on screen', () => {
  const player = read('components/posts/PostVideoPlayer.tsx');
  assert.ok(!player.includes('This video could not play.'), 'no error sentence');
  assert.ok(!/accessibilityLabel=|>\s*Retry\s*</.test(player) || !player.includes('>Retry<'), 'no Retry label');
  assert.ok(!player.includes("styles.errorText"), 'no error text style rendered');
  assert.ok(!player.includes('loadTimedOut'), 'the timeout no longer shows an error');
});

test('retries are capped at three and back off', () => {
  const player = read('components/posts/PostVideoPlayer.tsx');
  assert.match(player, /const MAX_SILENT_RETRIES = 3;/);
  assert.match(player, /if \(retryAttempts\.current >= MAX_SILENT_RETRIES\) \{\s*setFailed\(true\);/);
  assert.match(player, /const delay = 1000 \* 2 \*\* \(retryAttempts\.current - 1\);/);
});

test('a good frame resets the budget, and scroll-back or tap retries silently', () => {
  const player = read('components/posts/PostVideoPlayer.tsx');
  assert.match(player, /if \(status === 'readyToPlay'\) \{\s*retryAttempts\.current = 0;/);
  assert.match(player, /const becameActive = active && !wasActive\.current;[\s\S]*?retryAttempts\.current = 0;/);
  assert.match(player, /const handlePress = \(\) => \{\s*if \(failed\) \{\s*retryAttempts\.current = 0;\s*void reloadClip\(\);/);
});

test('the spinner shows only while buffering, and a failed clip shows no play hint', () => {
  const player = read('components/posts/PostVideoPlayer.tsx');
  assert.match(player, /!failed && active && \(autoplay \|\| startedByUser\) && !isPlaying && status !== 'error'/);
  assert.match(player, /!failed && !isPlaying && status !== 'loading' && status !== 'error'/);
});

test('the Reel player has no user-facing video error text', () => {
  const reel = read('components/reels/ReelVideo.tsx');
  assert.ok(!/could not play|This video/i.test(reel), 'reel video shows no error sentence');
});
