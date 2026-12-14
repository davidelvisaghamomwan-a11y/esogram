#!/usr/bin/env node
/**
 * Reels caption checker: does a caption fit the hashtag rule?
 *
 *   node scripts/reels-caption-check.mjs caption.txt [another.txt ...]
 *   node scripts/reels-caption-check.mjs --text "sunset at the beach #goldenhour"
 *   pbpaste | node scripts/reels-caption-check.mjs -
 *
 * Rules:
 *   - up to 2,200 characters per caption
 *   - up to 5 hashtags per post
 *   - up to 20 photos and videos in one post (a carousel)
 *
 * A hashtag is a `#` followed by letters, numbers or an underscore. A `#` on
 * its own, or a `#` followed by a space, is not a hashtag. Nothing is uploaded
 * and nothing is changed: the caption text is only read.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The rules for the media in one post. */
export const POST_LIMITS = {
  /** Photos and videos a carousel can hold. */
  maxMedia: 20,
};

/** The caption rules. */
export const CAPTION_LIMITS = {
  /** Characters allowed in one caption. */
  maxCharacters: 2200,
  /** Hashtags allowed in one post. */
  maxHashtags: 5,
};

/**
 * Length of a caption in characters.
 *
 * Counts by code point, so one emoji is one character, not two. A space, a
 * newline and a `#` each count as one character.
 */
export function captionLength(text) {
  return Array.from(typeof text === 'string' ? text : '').length;
}

/**
 * Every hashtag in a caption, in the order they appear, without the `#`.
 *
 * A hashtag is a `#` plus one or more letters, numbers or underscores. The
 * letters are Unicode letters, so `#café` is a hashtag too.
 */
export function extractHashtags(text) {
  const tags = [];
  const pattern = /#([\p{L}\p{N}_]+)/gu;
  let match = pattern.exec(text);
  while (match !== null) {
    tags.push(match[1]);
    match = pattern.exec(text);
  }
  return tags;
}

/**
 * Applies the caption rules to one caption.
 *
 * The result is `pass` or `fail`, with the hashtags that were found.
 */
export function checkCaption(text) {
  const caption = typeof text === 'string' ? text : '';
  const hashtags = extractHashtags(caption);
  const checks = [];
  const problems = [];

  const characters = captionLength(caption);
  const lengthPass = characters <= CAPTION_LIMITS.maxCharacters;
  checks.push({
    check: 'characters',
    value: String(characters),
    pass: lengthPass,
    limit: `up to ${CAPTION_LIMITS.maxCharacters}`,
  });
  if (!lengthPass) {
    problems.push(
      `${characters} characters is over ${CAPTION_LIMITS.maxCharacters}: remove ${characters - CAPTION_LIMITS.maxCharacters}`
    );
  }

  const count = hashtags.length;
  const pass = count <= CAPTION_LIMITS.maxHashtags;
  checks.push({
    check: 'hashtags',
    value: String(count),
    pass,
    limit: `up to ${CAPTION_LIMITS.maxHashtags}`,
  });
  if (!pass) {
    problems.push(
      `${count} hashtags is over ${CAPTION_LIMITS.maxHashtags}: remove ${count - CAPTION_LIMITS.maxHashtags}`
    );
  }
  if (caption.trim() === '') problems.push('the caption is empty');

  return {
    status: pass && lengthPass ? 'pass' : 'fail',
    hashtags,
    checks,
    problems,
  };
}

/**
 * Applies the carousel rule to a count of photos and videos.
 *
 * Returns null when no count is given, so the rule is left out of the report.
 */
export function checkCarousel(media) {
  if (media === null || media === undefined) return null;
  const count = Math.round(Number(media));
  if (!Number.isFinite(count) || count < 0) throw new Error('the media count must be 0 or more');
  const pass = count <= POST_LIMITS.maxMedia;
  const problems = [];
  if (!pass) {
    problems.push(`${count} items is over ${POST_LIMITS.maxMedia}: remove ${count - POST_LIMITS.maxMedia}`);
  }
  if (count === 0) problems.push('the post has no photos or videos');
  return {
    check: 'carousel',
    value: String(count),
    pass,
    limit: `up to ${POST_LIMITS.maxMedia}`,
    problems,
  };
}

/**
 * Applies every post rule: the caption rules and the carousel rule.
 * `media` is the number of photos and videos, or null to skip that rule.
 */
export function checkPost({ caption = '', media = null } = {}) {
  const result = checkCaption(caption);
  const carousel = checkCarousel(media);
  if (!carousel) return result;
  const { problems: carouselProblems, ...check } = carousel;
  result.checks.push(check);
  result.problems.push(...carouselProblems);
  if (!check.pass) result.status = 'fail';
  return result;
}

/** Reads one caption file, then checks it. Throws when the file cannot be read. */
export function checkFile(path) {
  const caption = readFileSync(path, 'utf8');
  return { caption, ...checkCaption(caption) };
}

const LABELS = { pass: 'PASS', fail: 'FAIL' };

function formatResult(label, result) {
  const lines = [`${label}`];
  for (const item of result.checks) {
    lines.push(`  ${item.check.padEnd(13)} ${item.value.padEnd(12)} ${item.pass ? 'ok  ' : 'fail'} ${item.limit}`);
  }
  if (result.hashtags.length > 0) {
    lines.push(`  found: ${result.hashtags.map((tag) => `#${tag}`).join(' ')}`);
  }
  for (const problem of result.problems) lines.push(`  -> ${problem}`);
  lines.push(`  result: ${LABELS[result.status] ?? result.status}`);
  return lines.join('\n');
}

function main(argv) {
  const targets = [];
  let text = null;
  let media = null;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--text') {
      text = argv[index + 1] ?? '';
      index += 1;
    } else if (argv[index] === '--media') {
      const value = argv[index + 1];
      index += 1;
      if (value === undefined || !/^\d+$/.test(value)) {
        console.error('--media needs a whole number, for example --media 6');
        return 2;
      }
      media = Number(value);
    } else {
      targets.push(argv[index]);
    }
  }

  if (text === null && targets.length === 0) {
    console.error('usage: node scripts/reels-caption-check.mjs <caption.txt> [more captions]');
    console.error('       node scripts/reels-caption-check.mjs --text "caption #tag" [--media 6]');
    console.error('       ... | node scripts/reels-caption-check.mjs - [--media 6]');
    console.error(
      `rules: up to ${CAPTION_LIMITS.maxCharacters} characters, up to ${CAPTION_LIMITS.maxHashtags} hashtags, up to ${POST_LIMITS.maxMedia} photos and videos`
    );
    return 2;
  }
  if (text !== null && targets.length > 0) {
    console.error('give a file, a pipe or --text, not more than one of them');
    return 2;
  }

  if (text !== null) {
    const result = checkPost({ caption: text, media });
    console.log(formatResult('--text', result));
    console.log('');
    return result.status === 'fail' ? 1 : 0;
  }

  let code = 0;
  for (const path of targets) {
    try {
      const caption = path === '-' ? readFileSync(0, 'utf8') : readFileSync(path, 'utf8');
      const result = checkPost({ caption, media });
      console.log(formatResult(path === '-' ? '(stdin)' : path, result));
      if (result.status === 'fail') code = Math.max(code, 1);
    } catch (error) {
      console.error(`${path}\n  -> cannot read: ${error instanceof Error ? error.message : String(error)}\n  result: ERROR`);
      code = Math.max(code, 2);
    }
    console.log('');
  }
  return code;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main(process.argv.slice(2));
}
