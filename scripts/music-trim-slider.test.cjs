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

/* The shared song picker starts at zero and uses the current media duration. */
assert.match(editor, /const musicSegmentSeconds = photoMode \? PHOTO_MUSIC_MAX_SECONDS : Math\.max\(0\.1, totalSeconds\)/);
const list = slice("{soundView === 'list' ? (", '<View style={styles.musicFooter}>');
assert.doesNotMatch(list, /musicTrim|Slide or tap to pick|<CustomSlider/);
assert.match(list, /<ScrollView\s+style=\{styles.musicList\}/);
const select = slice('const applySound = useCallback', '// Keep the saved music');
assert.match(select, /startTime: 0,\s*duration: musicSegmentSeconds,\s*loopToFit: true/);
assert.match(editor, /isLooping: loopSound, progressUpdateIntervalMillis: 50/);
assert.match(editor, /status\.didJustFinish \|\| \(passedEnd && status\.isPlaying\)/);
assert.match(editor, /if \(nextIndex === 0\) setPlaybackCycle/);
console.log('Automatic soundtrack and legacy timing checks passed');
