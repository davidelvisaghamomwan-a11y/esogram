const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const transpile = (path, mocks = {}) => {
  const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', output)((id) => {
    if (!(id in mocks)) throw new Error(`Unexpected import: ${id}`);
    return mocks[id];
  }, mod, mod.exports);
  return mod.exports;
};

const {
  PHOTO_MUSIC_MAX_SECONDS,
  photoMusicDurationMs,
  photoMusicMaxStart,
  photoMusicSelection,
  photoMusicStorySeconds,
  photoMusicWindowMs,
} = transpile('lib/media/photoMusic.ts');

assert.equal(PHOTO_MUSIC_MAX_SECONDS, 15);
assert.deepEqual(photoMusicSelection(60, 0), { startTime: 0, duration: 15 }, 'default photo clip is 15 seconds');
assert.deepEqual(photoMusicSelection(60, 12), { startTime: 12, duration: 15 }, 'any 15s part of a long song can be selected');
assert.deepEqual(photoMusicSelection(60, 100), { startTime: 45, duration: 15 }, 'the start stops at the last full 15s window');
assert.deepEqual(photoMusicSelection(8, 5), { startTime: 0, duration: 8 }, 'a song shorter than 15s plays in full');
assert.deepEqual(photoMusicSelection(15, 4), { startTime: 0, duration: 15 }, 'a 15s song plays from the start');
assert.deepEqual(photoMusicSelection(undefined, 6), { startTime: 6, duration: 15 }, 'an unknown song length keeps 15s');
assert.equal(photoMusicMaxStart(60), 45);
assert.equal(photoMusicMaxStart(8), 0);
assert.equal(photoMusicDurationMs(60, 10), 15000);
assert.equal(photoMusicDurationMs(7.5, 0), 7500);
assert.equal(photoMusicStorySeconds(60, 45), 15);
assert.equal(photoMusicStorySeconds(8.2, 0), 8.2);
assert.deepEqual(photoMusicWindowMs(60, 12.5), { startMs: 12500, durationMs: 15000 });

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
assert.ok(editor.includes('const PHOTO_MUSIC_EXPORT_MS = 15000;'), 'editor photo music export is 15s, not 5s');
assert.ok(editor.includes('photoMusicSelection(music.trackDuration, music.startTime)'), 'editor saves the selected photo clip');
assert.ok(editor.includes('duration: music.loopToFit ? storyDuration : photoMusic'), 'new photo stories fill their display time and old trims keep their lengths');

const picker = fs.readFileSync('app/create/add-music.tsx', 'utf8');
assert.ok(picker.includes('photoMusicSelection(row.duration, Number(startTime) || 0)'), 'photo post music picker uses the 15s window');
assert.ok(picker.includes('isPhotoDraft ? \'Edit photo music (15s max)\''), 'photo post music picker names the 15s limit');
assert.ok(!picker.includes('isPhotoDraft\n      ? [5, 10, 15, 30]'), 'photo post music does not offer a 5s clip');

const player = fs.readFileSync('components/posts/PostAudioRow.tsx', 'utf8');
assert.ok(player.includes('PHOTO_MUSIC_MAX_SECONDS'), 'photo post player caps the clip at 15s');
assert.ok(player.includes('audio.startTime'), 'photo post player starts at the saved start time');
assert.ok(player.includes('audio.duration'), 'photo post player uses the saved clip length');
assert.ok(player.includes('progressTrack'), 'photo post player shows a progress bar for the clip');

const storyViewer = fs.readFileSync('app/story/[username].tsx', 'utf8');
assert.ok(storyViewer.includes('storyPlaybackDuration(story)'), 'story progress bar matches the saved story duration');
assert.ok(storyViewer.includes('barMs / 1000'), 'story viewer passes the saved photo clip length to the soundtrack');

const worker = fs.readFileSync('worker/src/index.js', 'utf8');
assert.ok(worker.includes('ALTER TABLE posts ADD COLUMN audio_start_at REAL NOT NULL DEFAULT 0'));
assert.ok(worker.includes('ALTER TABLE posts ADD COLUMN audio_duration REAL'));
assert.ok(worker.includes('ALTER TABLE stories ADD COLUMN music_duration REAL'));
assert.ok(worker.includes('p.audio_start_at, p.audio_duration'));
assert.ok(worker.includes('start_at: Number(row.audio_start_at ?? 0) || 0'));
assert.ok(worker.includes('duration: row.music_duration === null'));
const insert = worker.match(/INSERT INTO posts \(([^)]+)\)\s*VALUES \(\$\{new Array\((\d+)\)\.fill\('\?'\)/);
assert.ok(insert, 'post insert uses placeholders');
assert.equal(insert[1].split(',').length, Number(insert[2]), 'post insert has a placeholder for every column');

const schema = fs.readFileSync('worker/schema.sql', 'utf8');
assert.ok(schema.includes('audio_start_at REAL NOT NULL DEFAULT 0'));
assert.ok(schema.includes('audio_duration REAL'));

console.log('Photo music 15s checks passed');
