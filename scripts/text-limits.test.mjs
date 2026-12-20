import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CAPTION_LIMIT, COMMENT_LIMIT, STORY_TEXT_LIMIT, boundGeneratedCaption, captionIssue,
  characterCount, limitTextEdit, mentionsIn,
} from '../lib/textLimits.js';

test('paste, emoji and edits count characters without losing the existing suffix', () => {
  const emoji = '👨‍👩‍👧‍👦';
  assert.equal(characterCount(`é e\u0301\n${emoji}🇵🇹`), 6);
  assert.equal(limitTextEdit('', emoji.repeat(3000), CAPTION_LIMIT), emoji.repeat(2000));
  const caption = 'a'.repeat(1998) + 'bc';
  assert.equal(limitTextEdit(caption, 'Z' + caption, CAPTION_LIMIT), caption);
  assert.equal(limitTextEdit(caption, 'a'.repeat(1997) + emoji + 'bc', CAPTION_LIMIT), 'a'.repeat(1997) + emoji + 'bc');
  for (const limit of [COMMENT_LIMIT, STORY_TEXT_LIMIT]) {
    assert.equal(characterCount(limitTextEdit('', 'x\n'.repeat(1300), limit)), 2200);
  }
});

test('both limits block publication and keep authored text available to edit', () => {
  const tags = '#one #two #three #four #five #six';
  const handles = Array.from({ length: 21 }, (_, i) => `@user.${i}`).join(' ');
  assert.equal(limitTextEdit('', tags, CAPTION_LIMIT), tags);
  assert.equal(captionIssue(tags), 'You can use up to 5 hashtags');
  assert.equal(captionIssue(handles), 'You can use up to 20 mentions');
  assert.equal(captionIssue('x'.repeat(2001)), 'Use up to 2,000 characters');
  assert.equal(captionIssue('x'.repeat(2000)), null);
  assert.equal(mentionsIn(handles).length, 21);
  assert.equal(captionIssue(boundGeneratedCaption(tags + ' ' + handles + 'x'.repeat(2200))), null);
});
