import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  characterFolderLetter,
  groupCharacterProfiles,
  isCharacterFolderOpen,
  toggleOpenCharacterFolder,
} from '../lib/characterProfileFolders.ts';

const profile = (id, name, handle = id) => ({ id, name, handle });
const profiles = [
  profile('aasiya', 'Aasiya Saran', 'the_faceguru'),
  profile('zara', 'zara Wells', 'zara'),
  profile('bob', 'Bob Stone', 'bob'),
  profile('elodie', 'Élodie Martin', 'elodie'),
  profile('one', '1D Fan', 'fan1d'),
  profile('reel', '🎬 Reel Star', 'reelstar'),
  profile('symbol', '_under', 'under'),
];

// Aasiya Saran goes into folder A.
assert.equal(characterFolderLetter('Aasiya Saran'), 'A');
assert.equal(characterFolderLetter('aasiya saran'), 'A');
assert.equal(characterFolderLetter(' Élodie'), 'E');
assert.equal(characterFolderLetter('1D Fan'), '#');
assert.equal(characterFolderLetter('🎬 Reel'), '#');
assert.equal(characterFolderLetter(''), '#');

// Folders are A-Z with # last; each name appears once and is sorted inside.
let folders = groupCharacterProfiles(profiles);
assert.deepEqual(folders.map((folder) => folder.letter), ['A', 'B', 'E', 'Z', '#']);
assert.deepEqual(folders[0].profiles.map((row) => row.id), ['aasiya']);
assert.deepEqual(folders[1].profiles.map((row) => row.id), ['bob']);
assert.deepEqual(folders[2].profiles.map((row) => row.id), ['elodie']);
assert.deepEqual(folders[3].profiles.map((row) => row.id), ['zara']);
assert.deepEqual(folders[4].profiles.map((row) => row.name), ['_under', '🎬 Reel Star', '1D Fan']);
const allIds = folders.flatMap((folder) => folder.profiles.map((row) => row.id));
assert.equal(allIds.length, new Set(allIds).size, 'no duplicate profile in multiple folders');
assert.equal(allIds.length, profiles.length);

// Empty letters have no folder; counts match the profiles in each folder.
assert.equal(folders.some((folder) => ['C', 'D', 'Y'].includes(folder.letter)), false);
assert.deepEqual(folders.map((folder) => folder.profiles.length), [1, 1, 1, 1, 3]);

// Renaming Aasiya Saran (A) to Zara Saran (Z) moves her and updates both counts.
const renamed = profiles.map((row) => row.id === 'aasiya' ? { ...row, name: 'Zara Saran' } : row);
folders = groupCharacterProfiles(renamed);
assert.equal(folders.some((folder) => folder.letter === 'A'), false, 'empty A folder disappears');
const zFolder = folders.find((folder) => folder.letter === 'Z');
assert.deepEqual(zFolder.profiles.map((row) => row.id), ['aasiya', 'zara'], 'Z folder sorted A-Z after rename');
assert.equal(zFolder.profiles.length, 2);

// Search runs across all folders and returns only matching folders/profiles.
const searched = groupCharacterProfiles(profiles, 'aasiya');
assert.deepEqual(searched.map((folder) => folder.letter), ['A']);
assert.deepEqual(searched[0].profiles.map((row) => row.id), ['aasiya']);
const byHandle = groupCharacterProfiles(profiles, 'the_faceguru');
assert.deepEqual(byHandle.map((folder) => folder.letter), ['A']);
assert.deepEqual(groupCharacterProfiles(profiles, 'zzzz').map((folder) => folder.letter), []);

// Expanding one folder closes the previous one; tapping the open folder collapses it.
assert.equal(toggleOpenCharacterFolder(null, 'A'), 'A');
assert.equal(toggleOpenCharacterFolder('A', 'A'), null);
assert.equal(toggleOpenCharacterFolder('A', 'Z'), 'Z');

// Matching folders auto-expand while searching; a tap can still close one.
assert.equal(isCharacterFolderOpen('A', null, true, {}), true);
assert.equal(isCharacterFolderOpen('A', null, true, { A: true }), false);
assert.equal(isCharacterFolderOpen('A', null, false, {}), false);
assert.equal(isCharacterFolderOpen('A', 'A', false, {}), true);

// Screen wiring: Character profiles uses folders, folder rows, search and back collapse.
const screen = readFileSync('app/studio/characters.tsx', 'utf8');
assert.match(screen, /groupCharacterProfiles\(managed \?\? \[\], characterSearch\)/);
assert.match(screen, /Search character profiles/);
assert.match(screen, /setOpenLetter\(\(current\) => toggleOpenCharacterFolder\(current, folder\.letter\)\)/);
assert.match(screen, /hardwareBackPress/);
assert.match(screen, /\{expanded \? folder\.profiles\.map/);
assert.match(screen, /folder-open-outline/);

console.log('Character profile letter folder checks passed: A, rename A->Z, counts, # folder, search, expand/collapse');
