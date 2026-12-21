/**
 * Static UI checks for the story archive video thumbnail and delete flows.
 */
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const screen = readFileSync('app/profile/[username]/archive/stories.tsx', 'utf8');
const tile = readFileSync('components/story/StoryArchiveTile.tsx', 'utf8');
const api = readFileSync('lib/highlightApi.ts', 'utf8');
const store = readFileSync('store/storyStore.ts', 'utf8');
const uploads = readFileSync('lib/uploads.ts', 'utf8');
const backfill = readFileSync('scripts/backfill-story-posters.mjs', 'utf8');

// Video thumbnail: saved poster, first-frame client fallback, play icon, duration, broken placeholder + retry.
assert.ok(tile.includes('useVideoPlayer'), 'video tile can show a client-side first frame');
assert.ok(tile.includes('player.currentTime = 0.5'), 'video fallback seeks near the first frame');
assert.ok(tile.includes('StoryArchiveTile'), 'archive tiles use the shared thumbnail component');
assert.ok(tile.includes('playBadge'), 'video tile has a small play icon');
assert.ok(tile.includes('durationText'), 'video tile shows duration');
assert.ok(tile.includes('console.error'), 'broken media logs an error');
assert.ok(tile.includes('Retry thumbnail'), 'broken media shows a retry icon');
assert.ok(tile.includes('refresh-outline'), 'broken tile uses the retry icon');
assert.ok(store.includes('createPosterFrame({'), 'video upload generates a poster frame');
assert.ok(store.includes('poster_key: posterKey'), 'video upload saves the poster with the story');
assert.ok(uploads.includes('posterFrameTimeMs'), 'poster frame time helper exists');
assert.ok(backfill.includes("'-ss', String(seconds)"), 'server backfill uses ffmpeg frame extraction');
assert.ok(backfill.includes('r2'), 'server backfill reads and writes the stored video from R2');
assert.ok(backfill.includes('poster_key'), 'server backfill updates the story poster key');

// Long-press 2 seconds with haptic, selection UI, no open on long press.
assert.ok(screen.includes('delayLongPress={2000}'), 'archive tiles long-press for 2 seconds');
assert.ok(screen.includes('vibrateOnLongPress'), 'long press triggers haptic feedback');
assert.ok(screen.includes('ignorePressUntil'), 'release after long-press does not open the story');
assert.ok(screen.includes('selectedIds.size'), 'selected count drives selection mode');
assert.ok(screen.includes('`${selectedIds.size} selected`'), 'top bar shows X selected');
assert.ok(screen.includes('accessibilityLabel="Delete selected"'), 'top bar has a trash icon');
assert.ok(screen.includes('Permanently delete'), 'bottom action and confirm use Permanently delete');
assert.ok(screen.includes('Delete all archive'), 'archive menu has Delete all archive');
assert.ok(screen.includes("destructive"), 'Delete all archive is red/destructive');
assert.ok(screen.includes('Permanently delete?'), 'single delete confirm asks Permanently delete?');
assert.ok(screen.includes('This cannot be undone.'), 'single delete confirm warns it cannot be undone');
assert.ok(screen.includes('permanently?'), 'delete all confirm includes the count');
assert.ok(screen.includes('Delete failed. Try again'), 'failed delete flashes retry text');
assert.ok(screen.includes("show(target.count > 1 ?"), 'success notice only shows after the server call succeeds');
assert.ok(screen.includes('removedIds'), 'deleted tiles are removed from the grid immediately');
assert.ok(screen.includes('deleteArchivedStory'), 'screen calls the real single delete endpoint');
assert.ok(screen.includes('deleteAllArchivedStories'), 'screen calls the real delete-all endpoint');
assert.ok(api.includes("'/api/me/story-archive'"), 'delete-all API calls the server archive route');
assert.ok(api.includes('/api/stories/${encodeURIComponent(id)}'), 'single delete API calls the story delete route');

console.log('Story archive UI checks passed');
