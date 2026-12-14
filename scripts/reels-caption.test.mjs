/**
 * Checks for the Reels caption checker.
 *
 *   node scripts/reels-caption.test.mjs
 *
 * The captions are plain strings, so no fixture file is needed.
 */
import assert from 'node:assert/strict';
import {
  CAPTION_LIMITS,
  POST_LIMITS,
  captionLength,
  checkCaption,
  checkCarousel,
  checkPost,
  extractHashtags,
} from './reels-caption-check.mjs';

let checks = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  checks += 1;
}
function equal(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  checks += 1;
}

/* ------------------------------- counting -------------------------------- */

equal(extractHashtags('no tags here'), [], 'a caption without # has no hashtags');
equal(extractHashtags('a #sunset day'), ['sunset'], 'a hashtag keeps its letters');
equal(extractHashtags('#one #two #three'), ['one', 'two', 'three'], 'each hashtag is counted once');
equal(extractHashtags('#reels2026'), ['reels2026'], 'numbers are part of a hashtag');
equal(extractHashtags('#_draft'), ['_draft'], 'an underscore is part of a hashtag');
equal(extractHashtags('#café #naïve'), ['café', 'naïve'], 'letters with accents are letters');
equal(extractHashtags('a#b'), ['b'], 'a # after a word still starts a hashtag');
equal(extractHashtags('#one#two'), ['one', 'two'], 'two hashtags with no space are two');
equal(extractHashtags('# a space'), [], 'a # followed by a space is not a hashtag');
equal(extractHashtags('#'), [], 'a # alone is not a hashtag');
equal(extractHashtags('##two'), ['two'], 'a double # still starts one hashtag');
equal(extractHashtags(''), [], 'an empty string has no hashtags');

/* -------------------------------- length --------------------------------- */

equal(captionLength(''), 0, 'an empty caption has no characters');
equal(captionLength('abc'), 3, 'three letters are three characters');
equal(captionLength('a b\nc'), 5, 'spaces and newlines count');
equal(captionLength('#tag'), 4, 'the # is a character too');
equal(captionLength('😀'), 1, 'one emoji is one character');

/* --------------------------------- rules --------------------------------- */

equal(CAPTION_LIMITS.maxCharacters, 2200, 'the rule is 2200 characters');
equal(CAPTION_LIMITS.maxHashtags, 5, 'the rule is 5 hashtags');

equal(checkCaption('a'.repeat(2200)).status, 'pass', '2200 characters pass');
equal(checkCaption('a'.repeat(2201)).status, 'fail', '2201 characters fail');
equal(checkCaption('a'.repeat(2195) + ' #tag').status, 'pass', 'a caption at the limit with one hashtag passes');
equal(checkCaption('a'.repeat(2196) + ' #tag').status, 'fail', 'one character over the limit fails');

const long = checkCaption('a'.repeat(2300));
ok(
  long.problems.some((problem) => /remove 100/.test(problem)),
  'a long caption says how many characters to remove'
);
ok(
  !checkCaption('a'.repeat(2300)).checks.some((item) => item.check === 'characters' && item.pass),
  'the character check is marked as a fail'
);

equal(checkCaption('plain words').status, 'pass', 'a caption with no hashtags passes');
equal(checkCaption('').status, 'pass', 'an empty caption has no hashtags, so it passes');
equal(checkCaption('#a #b #c #d #e').status, 'pass', '5 hashtags pass');
equal(checkCaption('#a #b #c #d #e #f').status, 'fail', '6 hashtags fail');
equal(checkCaption('#one #two #three #four #five #six #seven').status, 'fail', '7 hashtags fail');

const five = checkCaption('sunset #beach #calm #golden #film #reels');
equal(five.hashtags, ['beach', 'calm', 'golden', 'film', 'reels'], 'the found hashtags are reported');
equal(five.problems, [], 'a valid caption reports no problem');

const over = checkCaption('#a #b #c #d #e #f #g');
ok(
  over.problems.some((problem) => /remove 2/.test(problem)) && over.problems.length === 1,
  'an over limit caption says how many to remove'
);
ok(
  checkCaption('   ').problems.some((problem) => /empty/.test(problem)),
  'a blank caption says it is empty'
);

/* ------------------------------- carousel -------------------------------- */

equal(POST_LIMITS.maxMedia, 20, 'the rule is 20 photos and videos');
equal(checkCarousel(null), null, 'no media count leaves the rule out');
equal(checkCarousel(1).pass, true, 'one photo is a valid post');
equal(checkCarousel(20).pass, true, '20 items pass');
equal(checkCarousel(21).pass, false, '21 items fail');
equal(checkCarousel(0).pass, true, 'a count of 0 does not break the rule');
ok(checkCarousel(0).problems.some((problem) => /no photos or videos/.test(problem)), 'an empty post says so');
ok(
  checkCarousel(23).problems.some((problem) => /remove 3/.test(problem)),
  'an over limit carousel says how many to remove'
);
assert.throws(() => checkCarousel(-1), /0 or more/);
checks += 1;

/* -------------------------------- a post --------------------------------- */

equal(checkPost({ caption: '#a #b', media: 3 }).status, 'pass', 'a caption and 3 items pass');
equal(checkPost({ caption: '#a', media: 21 }).status, 'fail', 'a full caption with 21 items fails');
equal(checkPost({ caption: 'a'.repeat(2300), media: 3 }).status, 'fail', 'a long caption fails with 3 items');
equal(checkPost({ caption: '#a', media: null }).status, 'pass', 'a post with no media count is checked for its caption only');
equal(
  checkPost({ caption: '#a', media: 21 }).checks.map((item) => item.check),
  ['characters', 'hashtags', 'carousel'],
  'a post reports all three rules'
);

console.log(`reels-caption: ${checks} checks passed`);
