import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';

const editor = readFileSync('src/screens/TikTokStyleEditor/TikTokStyleEditor.tsx', 'utf8');
const worker = readFileSync('worker/src/index.js', 'utf8');
const audioPlayback = readFileSync('lib/audioPlayback.ts', 'utf8');

function slice(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from);
  assert.ok(from >= 0 && to > from, `Missing block: ${start}`);
  return source.slice(from, to);
}

const compiled = ts.transpileModule(audioPlayback, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', compiled)((id) => {
  if (id === './audius') return { getAudiusStreamUrl: (trackId) => `https://api.test/api/music/tracks/${trackId}/stream` };
  if (id === './config') return { isApiConfigured: true };
  throw new Error(`Unexpected import ${id}`);
}, mod, mod.exports);

test('editor stream URL uses the stable Worker stream and never an expired preview URL', () => {
  assert.equal(
    mod.exports.editorMusicStreamUrl({ id: 'vj4qAR6', previewUrl: 'https://expired.example/old.mp3' }),
    'https://api.test/api/music/tracks/vj4qAR6/stream',
  );
  assert.equal(
    mod.exports.editorMusicStreamUrl({ id: 'audio-original-1', isOriginal: true, previewUrl: 'https://files.test/voice.mp3' }),
    'https://files.test/voice.mp3',
    'original audio keeps its file URL',
  );
  assert.equal(mod.exports.editorMusicStreamUrl(null), null);
});

test('each open, tab or search context auto-selects row 0 exactly once', () => {
  const auto = slice(editor, '// Each open, tab or search context previews row 0 exactly once', 'const voiceCap');
  assert.ok(auto.includes("const pickerAutoKey = `${soundOpen ? 1 : 0}|${soundView}|${soundTab}|${searchOpen ? 1 : 0}|${searchOpen ? soundQuery.trim().toLowerCase() : ''}`;"), 'context key covers open, tab, view and search');
  assert.match(auto, /if \(autoPreviewKeyRef\.current === pickerAutoKey\) return;/, 'row refreshes and re-renders cannot retrigger auto-select');
  assert.match(auto, /const first = visibleRows\[0\];/, 'first visible row is the automatic choice');
  assert.match(auto, /if \(!first\) \{[\s\S]*?if \(soundLoading\) return;[\s\S]*?setPickerPlaying\(false\);[\s\S]*?setPreviewStatus\('idle'\);/, 'loading waits; empty results clear selection and pause');
  assert.match(auto, /autoPreviewKeyRef\.current = pickerAutoKey;\s*applySound\(first, \{ restart: true, automaticPreview: true \}\);/, 'first row selected and previewed from the start once per context');
  assert.match(auto, /\}, \[pickerAutoKey, soundLoading, soundOpen, soundView, visibleRows\]\);/, 'row arrival triggers the first-row pick, guarded by the context key');
  const fetch = slice(editor, 'if (!soundOpen || soundView !== \'list\') return;', 'const visibleRows');
  assert.match(fetch, /setSoundRows\(\[\]\);/, 'stale rows are cleared when the list reloads');
  assert.match(fetch, /recentTracksRef\.current, \.\.\.favoriteTracksRef\.current/, 'artist snapshot is read from refs');
  assert.match(fetch, /\}, \[searchOpen, soundOpen, soundQuery, soundTab, soundView\]\);/, 'remembering a song cannot refetch or reorder the open list');
});

test('the first preview loops the same song and never advances on its own', () => {
  const load = slice(editor, 'const musicSource = appActive ? editorMusicStreamUrl(music) : null;', '// Start, pause and restart the loaded song');
  assert.match(load, /isLooping: loopSound/, 'native player loops the chosen track');
  assert.match(load, /if \(status\.didJustFinish \|\| \(passedEnd && status\.isPlaying\)\) \{[\s\S]*?setPositionAsync\(startMs\)[\s\S]*?sound\.playAsync\(\)/, 'preview end restarts the same sound at its start');
  assert.ok(!load.includes('applySound(') && !load.includes('setMusic('), 'the end callback never selects another row');
  const autoMusic = slice(editor, '// Only the initial editor load', '// Keep the saved music clip matched');
  assert.match(autoMusic, /if \(!active \|\| !appActiveRef\.current \|\| signal\.aborted/, 'stale recommendations are ignored');
  assert.doesNotMatch(autoMusic, /setMusic\(/, 'auto music only populates recommendations, never the soundtrack');
  assert.match(autoMusic, /setMusicAlternatives\(primaryTrack \? \[primaryTrack, \.\.\.alternatives\] : alternatives\)/);
});

test('tapping the same track toggles pause/resume; another track replaces it', () => {
  const apply = slice(editor, 'const applySound = useCallback', '// Only the initial editor load');
  assert.match(apply, /if \(music\?\.id === track\.id\) \{/, 'same row is handled as a toggle');
  assert.match(apply, /if \(pickerPlaying\) \{[\s\S]*?setPickerPlaying\(false\);[\s\S]*?setPreviewStatus\('paused'\);[\s\S]*?pauseAsync\(\)/, 'tap same playing row pauses');
  assert.match(apply, /setPreviewStatus\('loading'\);[\s\S]*?sound\.playAsync\(\)/, 'tap same paused row resumes; loading shows until real playback');
  assert.match(apply, /if \(previewStatus === 'error'\) \{[\s\S]*?setMusicLoadAttempt\(\(value\) => value \+ 1\);/, 'tap error row retries loading');
  assert.match(apply, /setPreviewStatus\('loading'\);[\s\S]*?setMusic\(\{/, 'different song enters loading before the new player starts');
  assert.ok(apply.indexOf("setPreviewStatus('loading')") < apply.indexOf('setMusic({'), 'loading state is set before replacing the track');
});

test('audio state comes from the native player and failures enter a silent preview', () => {
  const load = slice(editor, 'const musicSource = appActive ? editorMusicStreamUrl(music) : null;', '// Start, pause and restart the loaded song');
  assert.match(load, /const musicSource = appActive \? editorMusicStreamUrl\(music\) : null;/, 'stream URL is resolved fresh from the track id');
  assert.match(load, /if \(status\.isPlaying\) \{\s*setPreviewStatus\('playing'\);/, 'playing bars require real native playback');
  assert.match(load, /else if \(status\.isBuffering\) \{\s*setPreviewStatus\('loading'\);/, 'buffering shows loading');
  assert.match(load, /const result = await sound\.playAsync\(\);\s*if \(result\?\.isLoaded && result\.isPlaying\) setPreviewStatus\('playing'\);/, 'play result also confirms real playback');
  assert.match(load, /playsInSilentModeIOS: true,[\s\S]*?interruptionModeAndroid: InterruptionModeAndroid\.DoNotMix,[\s\S]*?shouldDuckAndroid: false,[\s\S]*?playThroughEarpieceAndroid: false,/, 'normal media stream, audio focus and phone volume keys');
  assert.match(editor, /interruptionModeIOS: InterruptionModeIOS\.DoNotMix,/, 'iOS playback interruption mode is explicit');
  assert.match(editor, /progressUpdateIntervalMillis: 50/, 'progress updates for the preview bar');
  assert.match(editor, /const active = music\?\.id === track\.id;\n\s*const playingNow = active && previewStatus === 'playing';/);
  assert.match(editor, /playing=\{playingNow\}/, 'waveform animates only while playing');
  assert.match(load, /silenceFailedMusic\('load', token\)/);
  assert.match(load, /silenceFailedMusic\('decode', token\)/);
  assert.match(load, /silenceFailedMusic\('timeout', token\)/);
  assert.doesNotMatch(editor, /musicRetry|musicRowError|Could not play this song/);
  assert.ok(!editor.includes('musicProgressRow'), 'rows do not show the extra progress bar');
});

test('picker open, close, Done and posting keep the right song', () => {
  const picker = slice(editor, 'const showSoundPicker = () =>', 'const saveDraftAndClose');
  assert.match(picker, /committedMusicRef\.current = music;/, 'opening stores the attached song');
  assert.match(picker, /setSoundRows\(\[\]\);/, 'reopen resets the list before first-row preview');
  assert.match(picker, /setPickerPlaying\(false\);[\s\S]*?setSoundOpen\(true\);/, 'sheet opens with a fresh preview state');
  assert.match(picker, /if \(addedSoundMuted\) \{[\s\S]*?setMusicMuted\(false\);[\s\S]*?setMusicVolume\(defaultMusicLevel\);/, 'opening unmutes so the preview is audible');
  const close = slice(editor, 'const closeSounds = useCallback', '// Done commits only a track');
  assert.match(close, /const restored = committedMusicRef\.current;/, 'cancel reads the attached song');
  assert.match(close, /setMusic\(\(current\) => \(current === restored \? current : restored\)\);/, 'cancel restores the attached song');
  assert.match(close, /setPickerPlaying\(false\);[\s\S]*?setSoundOpen\(false\);/, 'preview stops when the sheet closes');
  const commit = slice(editor, 'const commitSounds = useCallback', '/** Select a track in the picker');
  assert.match(commit, /pickerExplicitSelection\.current\s*\?\s*pickerSelectedMusicRef\.current\s*:\s*committedMusicRef\.current/,
    'Done keeps a tapped track or restores the prior song after autoplay only');
  assert.match(commit, /setMusic\(selected\);/, 'the committed selection becomes the editor soundtrack');
  assert.ok(!editor.includes('accessibilityLabel={`Use ${track.title}`}'), 'active row has no extra check button');
  assert.match(editor, /onPress=\{commitSounds\} style=\{styles\.volumeDone\}/, 'Volume Done commits the song');
  assert.match(editor, /void stopVoicePlayback\(\);/, 'opening the picker stops voiceover preview');
  assert.match(editor, /useAudioPreviewStore\.getState\(\)\.stop\(\);/, 'only one music preview can run in the editor');
});

test('worker stream redirects Android and web players to the signed CDN', () => {
  assert.ok(worker.includes("'GET', /^\\/api\\/music\\/tracks\\/(?<id>[^/]+)\\/stream$/, musicTrackStream"), 'GET stream route exists');
  assert.ok(worker.includes("'HEAD', /^\\/api\\/music\\/tracks\\/(?<id>[^/]+)\\/stream$/, musicTrackStream"), 'HEAD stream route exists');
  assert.match(worker, /headers\.set\('location', target\)/, 'redirect points to the signed CDN address');
  assert.match(worker, /new Response\(null, \{ status: 302, headers \}\)/, 'stream answers with a 302 redirect');
  assert.match(worker, /if \(target\.protocol !== 'https:'\)/, 'only HTTPS stream addresses are allowed');
  assert.match(worker, /rememberAudiusEntry\(audiusStreamTargets, trackId, target\.toString\(\), 60_000\)/, 'the resolved CDN address is cached');
});
