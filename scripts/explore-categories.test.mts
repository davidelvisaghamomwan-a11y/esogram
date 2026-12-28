/**
 * Explore category classification and fallback ordering.
 *
 * Runs on Node alone (Node 22.6+ strips the types):
 *   node scripts/explore-categories.test.mts
 */
import assert from 'node:assert/strict';
import {
  categoryById,
  categoryForTile,
  categoryPriority,
  hashtagsFromCaption,
  orderTilesByCategory,
} from '../lib/exploreCategories.ts';

// Word-aware matching: "brunch" is food, not Fitness through "run"; "party"
// does not land in Art through "art".
assert.equal(categoryForTile('I love a good brunch date', []), 'food');
assert.equal(categoryForTile('What a great party last night', []), 'all');
assert.equal(categoryForTile('Morning run in the park', []), 'fitness');
assert.equal(categoryForTile('Trip to Kyoto this summer', []), 'travel');
assert.equal(categoryForTile('Backless Summer outfit', []), 'fashion');
assert.equal(categoryForTile('Music festival tonight', []), 'music');
assert.equal(categoryForTile('Weekend hike on the trail', []), 'nature');
assert.equal(categoryForTile('New phone setup', []), 'tech');
assert.equal(categoryForTile('Am I lost?', []), 'all');

// Captions carry hashtags even when the database tags column is empty.
assert.deepEqual(hashtagsFromCaption('Loving #travelgram and #FitnessMotivation ✨'), [
  'travelgram',
  'fitnessmotivation',
]);
assert.equal(categoryForTile('Nothing beats a quiet day #lifestyle', []), 'all');
assert.equal(categoryForTile('Our new collection #style', []), 'fashion');
assert.equal(categoryForTile('Creating every day #art', []), 'art');
assert.equal(categoryForTile('Live set tonight #musiclover', []), 'music');

// Unknown category ids fall back to All.
assert.equal(categoryById('missing').id, 'all');
assert.equal(categoryById('food').id, 'food');

// A sparse category leads with exact matches, then fills with unclassified
// posts, then everything else, so no chip renders an empty wall.
const tiles = [
  { id: 'other', category: 'fashion' },
  { id: 'unmatched', category: 'all' },
  { id: 'exact-1', category: 'food' },
  { id: 'exact-2', category: 'food' },
];
assert.equal(categoryPriority('food', 'food'), 2);
assert.equal(categoryPriority('all', 'food'), 1);
assert.equal(categoryPriority('fashion', 'food'), 0);
assert.deepEqual(
  orderTilesByCategory(tiles, 'food').map((tile) => tile.id),
  ['exact-1', 'exact-2', 'unmatched', 'other']
);
assert.deepEqual(
  orderTilesByCategory(tiles, 'all').map((tile) => tile.id),
  ['other', 'unmatched', 'exact-1', 'exact-2']
);
assert.deepEqual(
  orderTilesByCategory(tiles, 'tech').map((tile) => tile.id),
  ['unmatched', 'other', 'exact-1', 'exact-2']
);

console.log('Explore category classification and fallback ordering pass.');
