import { test } from 'node:test';
import assert from 'node:assert/strict';
import { musicSheetDetents, nearestMusicDetent } from '../src/screens/TikTokStyleEditor/musicSheetLayout.ts';

test('both detents fit each viewport and preserve the expanded safe-area sliver', () => {
  for (const [height, inset] of [[640, 24], [844, 47], [915, 24], [1024, 24], [390, 0]]) {
    const sizes = musicSheetDetents(height, inset);
    assert.equal(sizes.peek, height * 0.6);
    assert.equal(height - sizes.expanded, inset + 64);
    assert.equal(nearestMusicDetent(sizes.peek + 6, 0, sizes), 'peek');
    assert.equal(nearestMusicDetent(sizes.expanded - 6, 0, sizes), 'expanded');
    assert.equal(nearestMusicDetent(sizes.expanded - 6, 5, sizes), 'peek');
  }
});
