import { graphemeSegments } from 'unicode-segmenter/grapheme';

// Shared by React Native and the Worker. Count user-perceived characters.
export const CAPTION_LIMIT = 2000;
export const COMMENT_LIMIT = 2200;
export const STORY_TEXT_LIMIT = 2200;
const parts = (text) => Array.from(graphemeSegments(text), ({ segment }) => segment);
export const characterCount = (text) => parts(text).length;
export const truncateCharacters = (text, limit) => parts(text).slice(0, limit).join('');
export const hashtagPattern = /#[\p{L}\p{M}\p{N}_]+/gu;
export const mentionPattern = /@[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*/g;
export const mentionsIn = (text) => Array.from(text.matchAll(mentionPattern), ([name]) => name.slice(1).toLowerCase());

export function limitTextEdit(previous, next, limit) {
  const before = parts(previous), after = parts(next);
  if (after.length <= limit) return next;
  // Preserve legacy captions while the author edits them down.
  if (before.length > limit) return after.length < before.length ? next : previous;
  let start = 0, end = 0;
  while (start < before.length && before[start] === after[start]) start++;
  while (end < before.length - start && before[before.length - end - 1] === after[after.length - end - 1]) end++;
  return [...after.slice(0, start), ...after.slice(start, Math.min(after.length - end, limit - end)), ...after.slice(after.length - end)].join('');
}

export function captionIssue(text) {
  if (characterCount(text) > CAPTION_LIMIT) return 'Use up to 2,000 characters';
  if (Array.from(text.matchAll(hashtagPattern)).length > 5) return 'You can use up to 5 hashtags';
  if (mentionsIn(text).length > 20) return 'You can use up to 20 mentions';
  return null;
}

export function boundGeneratedCaption(text) {
  let hashtags = 0, mentions = 0;
  return truncateCharacters(text, CAPTION_LIMIT)
    .replace(hashtagPattern, (tag) => ++hashtags <= 5 ? tag : '')
    .replace(mentionPattern, (tag) => ++mentions <= 20 ? tag : '').trim();
}
