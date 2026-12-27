import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_INSTAGRAM_PROFILES, parseInstagramProfileInputs } from '../lib/instagramProfileInput.ts';

assert.equal(MAX_INSTAGRAM_PROFILES, 5);

// One link, handle or URL still works.
assert.deepEqual(parseInstagramProfileInputs('https://www.instagram.com/first.profile/'), [
  { input: 'https://www.instagram.com/first.profile/', username: 'first.profile' },
]);
assert.deepEqual(parseInstagramProfileInputs('@single_user'), [{ input: '@single_user', username: 'single_user' }]);

// Five profiles arrive together from lines, commas and spaces.
const five = parseInstagramProfileInputs([
  'https://www.instagram.com/one/',
  '@two',
  'instagram.com/three?igsh=abc',
  'four, five',
].join('\n'));
assert.deepEqual(five.map((item) => item.username), ['one', 'two', 'three', 'four', 'five']);
assert.equal(five[2].input, 'instagram.com/three?igsh=abc');

// Six profiles are rejected, not silently cut.
assert.throws(() => parseInstagramProfileInputs('one two three four five six'), /up to 5/);
// Duplicates and empty text are rejected with clear messages.
assert.throws(() => parseInstagramProfileInputs('@same\ninstagram.com/SAME/'), /must be different/);
assert.throws(() => parseInstagramProfileInputs('   '), /at least one/);
assert.throws(() => parseInstagramProfileInputs('https://www.instagram.com/p/abc/'), /valid Instagram/);

// Screen wiring: one action can start and step up to five profiles.
const screen = readFileSync('app/studio/characters.tsx', 'utf8');
assert.match(screen, /parseInstagramProfileInputs\(instagramUrl\)/);
assert.match(screen, /importBatch/);
assert.match(screen, /Instagram profile links \(up to 5\)/);
assert.match(screen, /for \(let index = 0; index < batch\.length; index \+= 1\)/);
assert.match(screen, /startInstagramImport\(item\.input, true, true\)/);
assert.match(screen, /instagramImportStep\(job\.id\)/);

console.log('Instagram batch import checks passed: 1, 5, limit, duplicates, screen wiring');
