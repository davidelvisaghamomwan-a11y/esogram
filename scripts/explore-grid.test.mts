import assert from 'node:assert/strict';
import { packExploreRows } from '../lib/exploreGridRows.ts';
import type { ExplorePost } from '../types/ExplorePost.ts';

for (let length = 0; length <= 35; length++) {
  const posts: ExplorePost[] = Array.from({ length }, (_, index) => ({
    id: String(index), mediaUrl: `https://example.test/${index}.jpg`,
    isReel: false, isCarousel: false, likesCount: 0, createdAt: '2026-01-01',
  }));
  const rows = packExploreRows(posts);
  assert.deepEqual(rows.flatMap((row) => row.items.map((post) => post.id)), posts.map((post) => post.id));
  assert.equal(new Set(rows.map((row) => row.key)).size, rows.length);
  for (const row of rows) {
    assert.ok(row.items.length >= 1 && row.items.length <= 3);
    if (row.kind === 'large') {
      assert.equal(Number(row.items[0].id) % 10, 0);
      assert.equal(row.items.length, 3);
    }
  }
}
console.log('Explore grid packing preserves tile order and handles incomplete groups.');
