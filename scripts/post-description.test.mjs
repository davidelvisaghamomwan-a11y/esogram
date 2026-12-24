import assert from 'node:assert/strict';
import { test } from 'node:test';
import { postDescription, postDescriptionFirstLine } from '../lib/postDescription.ts';
import { restorePostDetails } from '../src/screens/TikTokStyleEditor/postDraftState.ts';

test('shows the description from captions made by the old title composer', () => {
  assert.equal(postDescription('Old title\n\nThe description #tag', 'Old title'), 'The description #tag');
  assert.equal(postDescription('Old title', 'Old title'), '');
});

test('preserves unrelated or title-free captions', () => {
  assert.equal(postDescription('A different description', 'Old title'), 'A different description');
  assert.equal(postDescription('Old title is part of a sentence', 'Old title'), 'Old title is part of a sentence');
  assert.equal(postDescription('New description #tag', ''), 'New description #tag');
  assert.equal(postDescription(null, null), '');
});

test('restores old draft settings but discards the retired title', () => {
  const restored = restorePostDetails({ title: 'Old title', linkUrl: 'https://example.test' });
  assert.equal(restored.title, '');
  assert.equal(restored.linkUrl, 'https://example.test');
  assert.equal(restorePostDetails().title, '');
});

test('share text uses the description first line', () => {
  assert.equal(postDescriptionFirstLine(' First line \nSecond line'), 'First line');
  assert.equal(postDescriptionFirstLine(''), '');
});
