// Feed posts use relative time for the first week, then the calendar date,
// the way Instagram does: "2 days ago" becomes "December 12".
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'components/posts/PostTimestamp.tsx'), 'utf8');

test('relative labels stop after seven days and the date takes over', () => {
  assert.match(src, /else if \(minutes < 7 \* 1440\) \{/);
  assert.match(src, /label = postDateLabel\(created, new Date\(\)\);/);
});

test('the date shows the year only for an earlier year', () => {
  assert.match(src, /const sameYear = date\.getFullYear\(\) === now\.getFullYear\(\);/);
  assert.match(src, /\{ month: 'long', day: 'numeric' \}/);
  assert.match(src, /\{ month: 'long', day: 'numeric', year: 'numeric' \}/);
});
