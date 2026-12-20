const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

const transpile = (path) => {
  const output = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', output)((id) => {
    if (id !== './photoMusic') throw new Error(`Unexpected import: ${id}`);
    return {};
  }, mod, mod.exports);
  return mod.exports;
};

const {
  musicSegmentMaxStart,
  musicSegmentSelection,
  photoMusicMaxStart,
  photoMusicSelection,
} = transpile('lib/media/photoMusic.ts');

/* Video music uses a segment as long as the video. Photos keep 15s. */
assert.deepEqual(musicSegmentSelection(60, 12, 20), { startTime: 12, duration: 20 }, 'video segment equals video length');
assert.deepEqual(musicSegmentSelection(60, 100, 20), { startTime: 40, duration: 20 }, 'start stops at song end minus video length');
assert.deepEqual(musicSegmentSelection(8, 5, 20), { startTime: 0, duration: 8 }, 'a song shorter than the video plays in full');
assert.deepEqual(musicSegmentSelection(60, 5, 8), { startTime: 5, duration: 8 }, 'a video shorter than 15s uses its own length');
assert.equal(musicSegmentMaxStart(60, 20), 40);
assert.equal(musicSegmentMaxStart(8, 20), 0);
assert.equal(musicSegmentMaxStart(60, 8), 52);
assert.deepEqual(photoMusicSelection(60, 12), { startTime: 12, duration: 15 }, 'photo music still uses 15s');
assert.equal(photoMusicMaxStart(60), 45);

/* The shared slider accepts a tap or drag anywhere and snaps to 0.1s for time. */
const slider = fs.readFileSync('components/create/editor/CustomSlider.tsx', 'utf8');
assert.match(slider, /step\?: number;/, 'slider has a snap step');
assert.match(slider, /\.onBegin\(\(event\) => \{[\s\S]*?event\.x \/ trackWidth\.value/, 'a touch on the track jumps to that x position');
assert.match(slider, /\.onUpdate\(\(event\) => \{[\s\S]*?event\.x \/ trackWidth\.value/, 'a drag follows the finger x position');
assert.match(slider, /\.hitSlop\(\{ top: 8, bottom: 8, left: 8, right: 8 \}\)/, 'slider has a larger touch area');
assert.match(slider, /\.shouldCancelWhenOutside\(false\)/, 'slider keeps the drag when the finger leaves the track');
assert.match(slider, /root: \{ height: 48, justifyContent: 'center', paddingHorizontal: 8 \}/, 'slider row is at least 48 tall');
assert.match(slider, /area: \{ height: 48, justifyContent: 'center' \}/, 'slider touch area is at least 48 tall');
assert.match(slider, /runOnJS\(notifyChange\)\(Math\.round\(unit \* safeStep \* 1000\) \/ 1000\)/, 'live values use the snap step');

const editor = fs.readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const slice = (start, end) => {
  const from = editor.indexOf(start);
  const to = editor.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing editor block: ${start}`);
  return editor.slice(from, to);
};

/* Segment length and label follow the post type and length. */
assert.match(
  editor,
  /const musicSegmentSeconds = photoMode \? PHOTO_MUSIC_MAX_SECONDS : Math\.max\(0\.1, totalSeconds\)/,
  'photo music is 15s; video music is the full video length'
);
assert.match(editor, /const musicTrim = music && musicTrimSelection/, 'the trim control is no longer photo-only');
const trimView = slice('{musicTrim && music ? (', 'musicListContent');
assert.match(trimView, /\{photoMode \? 'Photo music' : 'Video music'\}/, 'the label matches photo or video');
assert.match(trimView, /Math\.round\(musicTrim\.duration \* 10\) \/ 10\}s/, 'the label shows the real segment length');
assert.match(trimView, /Slide or tap to pick any \{Math\.round\(musicTrim\.duration \* 10\) \/ 10\}s part of the song/, 'the hint shows the real length and mentions tapping');
assert.ok(!trimView.includes('Photo music ·'), 'no fixed Photo music label remains');
assert.ok(!trimView.includes('{PHOTO_MUSIC_MAX_SECONDS}s part'), 'no fixed 15s hint remains');
assert.match(trimView, /formatTrackTime\(musicTrim\.startTime\)\}–\{formatTrackTime\(musicTrim\.startTime \+ musicTrim\.duration\)\}/, 'the time range uses the live trim start');
assert.match(trimView, /step=\{0\.1\}/, 'the trim slider moves in 0.1s steps');
assert.match(trimView, /onChange=\{handleMusicTrimChange\}/, 'the trim slider updates live while dragging');
assert.match(trimView, /onChangeEnd=\{handleMusicTrimEnd\}/, 'the trim slider saves the selected start on release');

/* Live label, throttled seek, release save and looping selected part. */
const trimHandlers = slice('// Jump the preview song to a new start', '// Done on the Volume page');
assert.match(trimHandlers, /void sound\.setPositionAsync\(startMs\)\.then\(\(\) => sound\.playAsync\(\)\)/, 'the preview jumps to the new start and plays');
assert.match(trimHandlers, /setMusicTrimDraft\(next\)/, 'dragging updates the draft immediately');
assert.match(trimHandlers, /now - musicTrimSeekAt\.current < 150/, 'audio seeks are throttled while dragging');
assert.match(trimHandlers, /updatePhotoMusicStart\(next\)/, 'release saves the selected start time');
const setMusic = slice('const applySound = useCallback', '// Done on the Volume page');
assert.match(setMusic, /musicSegmentSelection\(track\.durationSec, 0, musicSegmentSeconds\)/, 'every chosen song uses its own duration and the current segment');
assert.match(setMusic, /duration: window\.duration/, 'the chosen music saves its segment length');
assert.match(setMusic, /const window = musicSegmentSelection\(current\.trackDuration, seconds, musicSegmentSeconds\)/, 'moving the trim clamps against the current song and segment');
assert.match(setMusic, /Keep the saved music clip matched to the current photo or video length/, 'changing video length updates the saved music clip');

const previewEffect = slice('// The chosen song loads once per track', '// Start, pause and restart the loaded song');
assert.match(previewEffect, /isLooping: false/, 'the preview does not loop the whole song natively');
assert.match(previewEffect, /progressUpdateIntervalMillis: 50/, 'the loop checks the segment end often');
assert.match(previewEffect, /status\.positionMillis >= startMs \+ durationMs - 60/, 'the preview detects the end of the selected part');
assert.match(previewEffect, /status\.isPlaying \|\| status\.didJustFinish/, 'a loop also restarts after the end of the track');
assert.match(previewEffect, /sound\s*\.setPositionAsync\(startMs\)\s*\.then\(\(\) => sound\.playAsync\(\)\)/, 'the preview loops back to the selected start');
assert.match(editor, /useEffect\(\(\) => \{[\s\S]*?if \(!musicLive\) \{[\s\S]*?pauseAsync\(\)[\s\S]*?setPositionAsync\(startMs\)\.then\(\(\) => sound\.playAsync\(\)\)[\s\S]*?\}, \[musicLive, playing, playbackCycle\]\);/, 'music pauses, resumes and restarts with the video preview');
const playback = slice('const onPlaybackStatus = useCallback', 'const togglePlay = useCallback');
assert.match(playback, /if \(nextIndex === 0\) setPlaybackCycle\(\(value\) => value \+ 1\)/, 'timeline loops restart the music start');
assert.match(playback, /setPlaying\(true\);\s*setPlaybackCycle\(\(value\) => value \+ 1\);/, 'single clip loops restart the music start');
assert.match(editor, /setMusicTrimAudition\(true\)/, 'touching the trim slider previews the chosen song');

/* Saved selected start is used in the final posted video. */
const reel = fs.readFileSync('lib/media/publishReel.ts', 'utf8');
assert.match(reel, /const musicStartMs = Math\.max\(0, \(input\.music\.startTime \?\? 0\) \* 1000\)/, 'posted video mixes music from the selected start');
assert.match(reel, /\(input\.music\.duration \?\? videoDurationMs \/ 1000\) \* 1000/, 'posted video music length defaults to the video length, not 15s');
assert.match(reel, /musicStartMs,/, 'posted video passes the selected start to the mixer');
assert.ok(editor.includes('photoMusicSelection(music.trackDuration, music.startTime)'), 'photo posts still save the selected 15s start');

console.log('Music trim slider checks passed');
